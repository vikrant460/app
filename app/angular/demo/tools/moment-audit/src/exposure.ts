import type { Project, SourceFile } from 'ts-morph';
import { findImportsOfFiles } from './file-imports';
import { findUsages, importsPackage } from './moment-usages';
import { toAbsolutePath } from './nx-workspace';
import type { Workspace, WorkspaceFile } from './nx-workspace';
import type { Exposure, Reference } from './report';

interface ExposureContext {
  workspace: Workspace;
  typeScriptProject: Project;
  packageNames: string[];
}

interface ProjectReference {
  projectName: string;
  momentFilePath: string;
  reference: Reference;
}

function countOtherDependents(
  dependents: Workspace['dependents'],
  projectName: string,
): number {
  return [...dependents.direct(projectName)].filter(
    (name) => name !== projectName,
  ).length;
}

function findReferencesInFile(
  { packageNames }: ExposureContext,
  { projectName, filePath }: WorkspaceFile,
  sourceFile: SourceFile,
  momentFilePaths: Set<string>,
): ProjectReference[] {
  const importedFrom = findImportsOfFiles(sourceFile, momentFilePaths);

  if (importedFrom.size === 0) {
    return [];
  }

  const momentCalls = importsPackage(sourceFile, packageNames)
    ? []
    : findUsages(sourceFile, packageNames);

  return [...importedFrom].map(([momentFilePath, { line, names }]) => ({
    projectName,
    momentFilePath,
    reference: {
      filePath,
      line,
      importedNames: names,
      momentCalls,
    },
  }));
}

function findReferencesInProject(
  context: ExposureContext,
  projectName: string,
  momentFilePaths: Set<string>,
): ProjectReference[] {
  const { workspace, typeScriptProject } = context;
  const files = workspace.filesByProject.get(projectName) ?? [];

  const sourceFiles = files.map(({ filePath }) =>
    typeScriptProject.addSourceFileAtPath(toAbsolutePath(filePath)),
  );

  const references = files.flatMap((file, index) =>
    findReferencesInFile(context, file, sourceFiles[index], momentFilePaths),
  );

  sourceFiles.forEach((sourceFile) =>
    typeScriptProject.removeSourceFile(sourceFile),
  );

  return references;
}

const byLocation = (a: Reference, b: Reference): number =>
  a.filePath.localeCompare(b.filePath) || a.line - b.line;

function buildExposure(
  { workspace }: ExposureContext,
  projectName: string,
  projectReferences: ProjectReference[],
): Exposure {
  const { projectGraph, dependents } = workspace;
  const referencesByProject = new Map<string, Reference[]>();

  projectReferences
    .filter((entry) => entry.projectName !== projectName)
    .forEach(({ projectName: importerName, reference }) =>
      referencesByProject.set(importerName, [
        ...(referencesByProject.get(importerName) ?? []),
        reference,
      ]),
    );

  return {
    dependentCount: countOtherDependents(dependents, projectName),

    importers: [...referencesByProject]
      .map(([importerName, references]) => ({
        projectName: importerName,
        projectType: projectGraph.nodes[importerName].type,
        dependentCount: countOtherDependents(dependents, importerName),
        references: references.sort(byLocation),
      }))
      .sort((a, b) => a.projectName.localeCompare(b.projectName)),

    sameProjectReferences: projectReferences
      .filter((entry) => entry.projectName === projectName)
      .map(({ reference }) => reference)
      .sort(byLocation),
  };
}

export function findExposures(
  context: ExposureContext,
  projectName: string,
  momentFilePaths: string[],
): Map<string, Exposure> {
  const projectNames = [
    ...new Set([
      projectName,
      ...context.workspace.dependents.direct(projectName),
    ]),
  ];

  const projectReferences = projectNames.flatMap((name) =>
    findReferencesInProject(context, name, new Set(momentFilePaths)),
  );

  return new Map(
    momentFilePaths.map((momentFilePath) => [
      momentFilePath,
      buildExposure(
        context,
        projectName,
        projectReferences.filter(
          (entry) => entry.momentFilePath === momentFilePath,
        ),
      ),
    ]),
  );
}
