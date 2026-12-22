import {
  createProjectFileMapUsingProjectGraph,
  createProjectGraphAsync,
  workspaceRoot,
} from '@nx/devkit';
import type { ProjectGraph } from '@nx/devkit';
import { join, relative, resolve } from 'node:path';
import { isInsidePath, toPosixPath } from './file-helpers';

export interface WorkspaceFile {
  projectName: string;
  filePath: string;
}

interface Dependents {
  direct: (projectName: string) => string[];
  all: (projectName: string) => Set<string>;
}

export interface Workspace {
  projectGraph: ProjectGraph;
  filesByProject: Map<string, WorkspaceFile[]>;
  dependents: Dependents;
}

const isTypeScriptSource = (filePath: string): boolean =>
  filePath.endsWith('.ts') && !filePath.endsWith('.d.ts');

function createDependents(projectGraph: ProjectGraph): Dependents {
  const directDependents = new Map<string, Set<string>>();
  Object.values(projectGraph.dependencies)
    .flat()
    .filter(
      ({ source, target }) =>
        projectGraph.nodes[source] && projectGraph.nodes[target],
    )
    .forEach(({ source, target }) =>
      directDependents.set(
        target,
        (directDependents.get(target) ?? new Set<string>()).add(source),
      ),
    );

  const direct = (projectName: string): string[] => [
    ...(directDependents.get(projectName) ?? []),
  ];

  const all = (projectName: string): Set<string> => {
    const found = new Set<string>();
    const queue = direct(projectName);
    for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
      if (name !== projectName && !found.has(name)) {
        found.add(name);
        queue.push(...direct(name));
      }
    }
    return found;
  };

  return { direct, all };
}

export async function loadWorkspace(): Promise<Workspace> {
  const projectGraph = await createProjectGraphAsync();
  const projectFileMap =
    await createProjectFileMapUsingProjectGraph(projectGraph);

  const filesByProject = new Map(
    Object.entries(projectFileMap).map(([projectName, projectFiles]) => [
      projectName,
      projectFiles
        .map(({ file }) => file)
        .filter(isTypeScriptSource)
        .map((filePath) => ({ projectName, filePath })),
    ]),
  );

  return {
    projectGraph,
    filesByProject,
    dependents: createDependents(projectGraph),
  };
}

export function findPackagesInWorkspace(
  projectGraph: ProjectGraph,
  packageNames: string[],
): string[] {
  const npmNodeNames = Object.keys(projectGraph.externalNodes ?? {});
  return packageNames.filter((packageName) =>
    npmNodeNames.some(
      (nodeName) =>
        nodeName === `npm:${packageName}` ||
        nodeName.startsWith(`npm:${packageName}@`),
    ),
  );
}

export const toAbsolutePath = (filePath: string): string =>
  toPosixPath(join(workspaceRoot, filePath));

export const toWorkspacePath = (path: string): string =>
  toPosixPath(relative(workspaceRoot, resolve(process.cwd(), path)));

export function findFilesUnder(
  workspace: Workspace,
  path: string,
): WorkspaceFile[] {
  const workspacePath = toWorkspacePath(path);
  return [...workspace.filesByProject.values()]
    .flat()
    .filter(({ filePath }) => isInsidePath(filePath, workspacePath));
}
