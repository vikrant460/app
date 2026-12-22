import type { Project } from 'ts-morph';
import { findExposures } from './exposure';
import { isTestFile } from './file-helpers';
import {
  findUsages,
  importsPackage,
  summarizeConstructions,
  summarizeUsages,
} from './moment-usages';
import {
  findFilesUnder,
  findPackagesInWorkspace,
  loadWorkspace,
  toAbsolutePath,
  toWorkspacePath,
} from './nx-workspace';
import type { Workspace, WorkspaceFile } from './nx-workspace';
import type { Exposure, MomentFileReport, Report, Usage } from './report';
import {
  assertPackageResolvable,
  createTypeScriptProject,
} from './typescript-project';

const PACKAGE_NAMES = ['moment', 'moment-timezone'];

interface AnalyzedFile {
  projectName: string;
  filePath: string;
  absolutePath: string;
  importsMoment: boolean;
  usages: Usage[];
}

function analyzeFile(
  typeScriptProject: Project,
  { projectName, filePath }: WorkspaceFile,
  packageNames: string[],
): AnalyzedFile {
  const sourceFile = typeScriptProject.addSourceFileAtPath(
    toAbsolutePath(filePath),
  );
  return {
    projectName,
    filePath,
    absolutePath: sourceFile.getFilePath(),
    importsMoment: importsPackage(sourceFile, packageNames),
    usages: findUsages(sourceFile, packageNames),
  };
}

function findExposuresByFile(
  workspace: Workspace,
  typeScriptProject: Project,
  packageNames: string[],
  files: AnalyzedFile[],
): Map<string, Exposure> {
  const absolutePathsByProject = new Map<string, string[]>();
  files
    .filter(
      ({ importsMoment, filePath, projectName }) =>
        importsMoment &&
        !isTestFile(filePath) &&
        [...workspace.dependents.all(projectName)].some(
          (name) => name !== projectName,
        ),
    )
    .forEach(({ projectName, absolutePath }) =>
      absolutePathsByProject.set(projectName, [
        ...(absolutePathsByProject.get(projectName) ?? []),
        absolutePath,
      ]),
    );

  const context = { workspace, typeScriptProject, packageNames };
  return new Map(
    [...absolutePathsByProject].flatMap(([projectName, absolutePaths]) => [
      ...findExposures(context, projectName, absolutePaths),
    ]),
  );
}

function findInstalledPackages(workspace: Workspace): string[] {
  const packageNames = findPackagesInWorkspace(
    workspace.projectGraph,
    PACKAGE_NAMES,
  );
  if (packageNames.length === 0) {
    throw new Error(
      `Nx does not list ${PACKAGE_NAMES.join(' or ')} as an npm package of this workspace`,
    );
  }
  return packageNames;
}

function findPathFiles(workspace: Workspace, path: string): WorkspaceFile[] {
  const pathFiles = findFilesUnder(workspace, path);
  if (pathFiles.length === 0) {
    throw new Error(
      `No TypeScript files found under "${path}". Use a path inside the workspace, like libs/shared-a or libs/shared-a/src/lib/use-moment.ts`,
    );
  }
  return pathFiles;
}

export async function audit(path: string): Promise<Report> {
  const workspace = await loadWorkspace();
  const packageNames = findInstalledPackages(workspace);
  const pathFiles = findPathFiles(workspace, path);

  const typeScriptProject = createTypeScriptProject();
  packageNames.forEach((packageName) =>
    assertPackageResolvable(typeScriptProject, packageName),
  );

  const momentFiles = pathFiles
    .map((file) => analyzeFile(typeScriptProject, file, packageNames))
    .filter(({ importsMoment, usages }) => importsMoment || usages.length > 0);
  const exposures = findExposuresByFile(
    workspace,
    typeScriptProject,
    packageNames,
    momentFiles,
  );

  const files: MomentFileReport[] = momentFiles
    .map(({ projectName, filePath, absolutePath, importsMoment, usages }) => ({
      filePath,
      projectName,
      importsMoment,
      usages,
      usageSummary: summarizeUsages(usages),
      constructions: summarizeConstructions(usages),
      exposure: exposures.get(absolutePath),
    }))
    .sort((a, b) => a.filePath.localeCompare(b.filePath));

  return {
    path: toWorkspacePath(path),
    packageNames,
    files,
    usageSummary: summarizeUsages(momentFiles.flatMap((f) => f.usages)),
    constructions: summarizeConstructions(momentFiles.flatMap((f) => f.usages)),
  };
}
