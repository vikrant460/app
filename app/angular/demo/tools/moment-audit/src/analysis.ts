// tools/moment-audit/src/analysis.ts
// Analysis only: no console output in this file.
import { workspaceRoot } from '@nx/devkit';
import type { ProjectGraph } from '@nx/devkit';
import { Node, Project, SyntaxKind, ts } from 'ts-morph';
import type { CallExpression, SourceFile } from 'ts-morph';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  findOwningPackage,
  isPathInsidePackage,
  isTestFile,
  toPosixPath,
} from './file-helpers';
import {
  findMomentTypeReferences,
  findRelatedPackageReferences,
} from './migration-notes';
import type { MigrationNote } from './migration-notes';
import { findCareReasons } from './usage-checks';

// One usage = one chain of package calls, e.g. moment().subtract(1, 'day').format('L')
export interface MomentUsage {
  filePath: string;
  line: number;
  pattern: string; // "moment().subtract().format()"
  apis: string[]; // ["moment()", ".subtract()", ".format()"]
  careReasons: string[]; // why this usage needs extra care when migrating (empty = plain usage)
  isTestFile: boolean;
}

export interface ProjectUsage {
  projectName: string;
  projectType: string | undefined;
  directPackages: string[]; // moment / moment-timezone, if the project depends on them (per Nx)
  relatedPackages: string[]; // packages that need moment, e.g. material-moment-adapter (per Nx)
  usages: MomentUsage[];
  importingFileCount: number; // files that import the package, even if they use nothing
  notes: MigrationNote[]; // only filled for the detailed view
}

export interface AnalysisOptions {
  packageNames: string[];
  relatedPackageNames: string[];
  absolutePathFilter?: string;
  includeNotes: boolean;
}

const PATTERNS_TO_SKIP = [
  '!**/node_modules/**',
  '!**/dist/**',
  '!**/.angular/**',
  '!**/.nx/**',
  '!**/coverage/**',
  '!**/*.d.ts',
];

// ---------- Which projects depend on which packages? (Nx) ----------

// Nx names npm packages "npm:moment" (or "npm:moment@2.29.4" when several versions exist)
function isNpmPackage(dependencyTarget: string, packageName: string): boolean {
  const npmNodeName = `npm:${packageName}`;
  return (
    dependencyTarget === npmNodeName ||
    dependencyTarget.startsWith(`${npmNodeName}@`)
  );
}

export function findPackagesProjectDependsOn(
  projectGraph: ProjectGraph,
  projectName: string,
  packageNames: string[],
): string[] {
  const dependencies = projectGraph.dependencies[projectName] ?? [];
  return packageNames.filter((packageName) =>
    dependencies.some((dependency) =>
      isNpmPackage(dependency.target, packageName),
    ),
  );
}

export function findProjectsUsingPackages(
  projectGraph: ProjectGraph,
  packageNames: string[],
): string[] {
  return Object.keys(projectGraph.nodes).filter(
    (projectName) =>
      findPackagesProjectDependsOn(projectGraph, projectName, packageNames)
        .length > 0,
  );
}

// Packages that need moment (@angular/material-moment-adapter, ngx-moment, ...), from Nx's npm dependency graph
export function findRelatedPackageNames(
  projectGraph: ProjectGraph,
  packageNames: string[],
): string[] {
  const externalNodes = projectGraph.externalNodes ?? {};
  const packageNameOf = (nodeName: string): string =>
    externalNodes[nodeName]?.data.packageName ?? nodeName.replace(/^npm:/, '');

  // "npm:moment" -> ["npm:moment-timezone", ...] (packages that depend on it)
  const dependentsByNode = new Map<string, string[]>();
  Object.entries(projectGraph.dependencies)
    .filter(([source]) => source.startsWith('npm:'))
    .forEach(([source, dependencies]) =>
      dependencies.forEach((dependency) =>
        dependentsByNode.set(dependency.target, [
          ...(dependentsByNode.get(dependency.target) ?? []),
          source,
        ]),
      ),
    );

  const collectDependents = (
    nodeNames: string[],
    visited: Set<string>,
  ): Set<string> => {
    nodeNames.forEach((nodeName) =>
      (dependentsByNode.get(nodeName) ?? [])
        .filter((dependent) => !visited.has(dependent))
        .forEach((dependent) =>
          collectDependents([dependent], visited.add(dependent)),
        ),
    );
    return visited;
  };

  const startNodes = Object.keys(externalNodes).filter((nodeName) =>
    packageNames.includes(packageNameOf(nodeName)),
  );
  const dependingByGraph = [...collectDependents(startNodes, new Set())].map(
    packageNameOf,
  );

  // Safety net: also packages whose name contains the package name (ngx-moment, ...), in case Nx has no link
  const dependingByName = Object.values(externalNodes)
    .map((externalNode) => externalNode.data.packageName)
    .filter((name) =>
      packageNames.some((packageName) => name.includes(packageName)),
    );

  return [...new Set([...dependingByGraph, ...dependingByName])].filter(
    (name) => !packageNames.includes(name),
  );
}

// ---------- TypeScript project setup ----------

export function createTypeScriptProject(): Project {
  const baseTsConfigPath = ['tsconfig.base.json', 'tsconfig.json']
    .map((fileName) => join(workspaceRoot, fileName))
    .find(existsSync);

  return new Project({
    tsConfigFilePath: baseTsConfigPath,
    skipAddingFilesFromTsConfig: true,
  });
}

// Stops the run instead of silently reporting 0 when TypeScript cannot see the package's types
export function assertPackageResolvable(
  typeScriptProject: Project,
  packageName: string,
): void {
  const containingFile = toPosixPath(join(workspaceRoot, 'package.json'));
  const { resolvedModule } = ts.resolveModuleName(
    packageName,
    containingFile,
    typeScriptProject.getCompilerOptions(),
    ts.sys,
  );

  if (!resolvedModule) {
    throw new Error(
      `TypeScript cannot resolve "${packageName}". Run npm install, and check moduleResolution in tsconfig.base.json. ` +
        'Without this, every project would show 0 usages.',
    );
  }
  if (!isPathInsidePackage(resolvedModule.resolvedFileName, packageName)) {
    throw new Error(
      `"${packageName}" resolved to ${resolvedModule.resolvedFileName}, expected a path inside node_modules/${packageName}/. ` +
        'Usages would not be recognised.',
    );
  }
}

// ---------- Which files belong to which project? (Nx) ----------

// A file belongs to the project with the longest matching root (handles nested projects)
function createOwnerFinder(
  projectGraph: ProjectGraph,
): (absoluteFilePath: string) => string | undefined {
  const nodesLongestRootFirst = Object.values(projectGraph.nodes).sort(
    (nodeA, nodeB) => nodeB.data.root.length - nodeA.data.root.length,
  );

  return (absoluteFilePath) => {
    const relativePath = toPosixPath(relative(workspaceRoot, absoluteFilePath));
    return nodesLongestRootFirst.find(
      (node) =>
        node.data.root === '.' || relativePath.startsWith(`${node.data.root}/`),
    )?.name;
  };
}

function loadProjectSourceFiles(
  typeScriptProject: Project,
  projectGraph: ProjectGraph,
  projectName: string,
  absolutePathFilter?: string,
): SourceFile[] {
  const findOwner = createOwnerFinder(projectGraph);
  const projectRootPath = toPosixPath(
    join(workspaceRoot, projectGraph.nodes[projectName].data.root),
  );

  return typeScriptProject
    .addSourceFilesAtPaths([`${projectRootPath}/**/*.ts`, ...PATTERNS_TO_SKIP])
    .filter((sourceFile) => findOwner(sourceFile.getFilePath()) === projectName)
    .filter(
      (sourceFile) =>
        !absolutePathFilter ||
        sourceFile
          .getFilePath()
          .toLowerCase()
          .startsWith(absolutePathFilter.toLowerCase()),
    ); // lower-cased because Windows paths are case-insensitive ("C:" vs "c:")
}

// ---------- Which calls are package calls, and how are they chained? (TypeScript) ----------

// moment() | moment.utc() | .format()  (static functions vs methods on a moment value)
function describeApi(declaration: Node, packageName: string): string {
  const symbolName = declaration.getSymbol()?.getName();

  const isCallingThePackageItself =
    symbolName === undefined ||
    symbolName === '__call' ||
    symbolName === packageName;
  if (isCallingThePackageItself) return `${packageName}()`;

  const isMethodOnValue =
    Node.isMethodSignature(declaration) ||
    Node.isMethodDeclaration(declaration);
  return isMethodOnValue
    ? `.${symbolName}()`
    : `${packageName}.${symbolName}()`;
}

function skipWrappers(node: Node): Node {
  return Node.isParenthesizedExpression(node) ||
    Node.isNonNullExpression(node) ||
    Node.isAsExpression(node)
    ? skipWrappers(node.getExpression())
    : node;
}

// In moment().add(1).format(), the receiver of .format() is the call moment().add(1)
function findReceiverCall(call: CallExpression): CallExpression | undefined {
  const callee = call.getExpression();
  if (!Node.isPropertyAccessExpression(callee)) return undefined;

  const receiver = skipWrappers(callee.getExpression());
  return Node.isCallExpression(receiver) ? receiver : undefined;
}

// [moment(), .add(), .format()] as call nodes, starting from the first call in the chain
function collectChainCalls(
  call: CallExpression,
  labelsByCall: Map<CallExpression, string>,
): CallExpression[] {
  const receiver = findReceiverCall(call);
  const receiverCalls =
    receiver && labelsByCall.has(receiver)
      ? collectChainCalls(receiver, labelsByCall)
      : [];
  return [...receiverCalls, call];
}

export function findPackageUsages(
  sourceFile: SourceFile,
  packageNames: string[],
): MomentUsage[] {
  const typeChecker = sourceFile.getProject().getTypeChecker();
  const filePath = sourceFile.getFilePath();

  // A call is a package call when the function being called is declared inside node_modules/<package>
  const labelledCalls = sourceFile
    .getDescendantsOfKind(SyntaxKind.CallExpression)
    .flatMap((call) => {
      const declaration = typeChecker
        .getResolvedSignature(call)
        ?.getDeclaration();
      const owningPackage =
        declaration &&
        findOwningPackage(
          declaration.getSourceFile().getFilePath(),
          packageNames,
        );

      return declaration && owningPackage
        ? [[call, describeApi(declaration, owningPackage)] as const]
        : [];
    });
  const labelsByCall = new Map(labelledCalls);
  const packageCalls = [...labelsByCall.keys()];

  // Calls that another package call is made on are part of a longer chain, not usages of their own
  const callsInsideLongerChains = new Set(packageCalls.map(findReceiverCall));

  return packageCalls
    .filter((call) => !callsInsideLongerChains.has(call))
    .map((outermostCall) => {
      const chainCalls = collectChainCalls(outermostCall, labelsByCall);
      const apis = chainCalls.map((call) => labelsByCall.get(call) ?? '?');
      return {
        filePath: relative(workspaceRoot, filePath),
        line: outermostCall.getStartLineNumber(),
        pattern: apis.join(''),
        apis,
        careReasons: findCareReasons(chainCalls, apis),
        isTestFile: isTestFile(filePath),
      };
    });
}

// import / import type / export ... from: counted when the module resolves into one of the packages
function importsPackage(
  sourceFile: SourceFile,
  packageNames: string[],
): boolean {
  return [
    ...sourceFile.getImportDeclarations(),
    ...sourceFile.getExportDeclarations(),
  ].some((declaration) => {
    const resolvedFile = declaration.getModuleSpecifierSourceFile();
    return (
      resolvedFile !== undefined &&
      findOwningPackage(resolvedFile.getFilePath(), packageNames) !== undefined
    );
  });
}

// ---------- Putting it together ----------

export function analyzeProject(
  projectGraph: ProjectGraph,
  typeScriptProject: Project,
  projectName: string,
  {
    packageNames,
    relatedPackageNames,
    absolutePathFilter,
    includeNotes,
  }: AnalysisOptions,
): ProjectUsage {
  const directPackages = findPackagesProjectDependsOn(
    projectGraph,
    projectName,
    packageNames,
  );
  const relatedPackages = findPackagesProjectDependsOn(
    projectGraph,
    projectName,
    relatedPackageNames,
  );

  // A project that does not depend on moment (per Nx) has no direct usage: skip reading its files unless notes are wanted
  const needsFileScan = directPackages.length > 0 || includeNotes;
  const sourceFiles = needsFileScan
    ? loadProjectSourceFiles(
        typeScriptProject,
        projectGraph,
        projectName,
        absolutePathFilter,
      )
    : [];

  return {
    projectName,
    projectType: projectGraph.nodes[projectName].type,
    directPackages,
    relatedPackages,
    usages: sourceFiles.flatMap((sourceFile) =>
      findPackageUsages(sourceFile, packageNames),
    ),
    importingFileCount: sourceFiles.filter((sourceFile) =>
      importsPackage(sourceFile, packageNames),
    ).length,
    notes: includeNotes
      ? sourceFiles.flatMap((sourceFile) => [
          ...findRelatedPackageReferences(sourceFile, relatedPackageNames),
          ...findMomentTypeReferences(sourceFile, packageNames),
        ])
      : [],
  };
}

// [["moment().format()", 9], ["moment().add().format()", 3], ...] sorted by most used
export function countUsagesByPattern(
  usages: MomentUsage[],
): [string, number][] {
  const countsByPattern = usages.reduce(
    (counts, usage) =>
      counts.set(usage.pattern, (counts.get(usage.pattern) ?? 0) + 1),
    new Map<string, number>(),
  );
  return [...countsByPattern].sort(
    ([patternA, countA], [patternB, countB]) =>
      countB - countA || patternA.localeCompare(patternB),
  );
}

export const countUsagesInCode = (projectUsage: ProjectUsage): number =>
  projectUsage.usages.filter((usage) => !usage.isTestFile).length;

export const countUsagesInTests = (projectUsage: ProjectUsage): number =>
  projectUsage.usages.filter((usage) => usage.isTestFile).length;

export type SortBy = 'usages' | 'name';

// Default: most usages in code first. Same count: alphabetical.
export function sortProjectUsages(
  projectUsages: ProjectUsage[],
  sortBy: SortBy,
): ProjectUsage[] {
  const byName = (a: ProjectUsage, b: ProjectUsage) =>
    a.projectName.localeCompare(b.projectName);
  const byUsagesInCode = (a: ProjectUsage, b: ProjectUsage) =>
    countUsagesInCode(b) - countUsagesInCode(a) || byName(a, b);

  return [...projectUsages].sort(sortBy === 'name' ? byName : byUsagesInCode);
}
