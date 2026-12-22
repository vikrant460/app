import { workspaceRoot } from '@nx/devkit';
import { Project, ts } from 'ts-morph';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isPathInsidePackage, toPosixPath } from './file-helpers';

export function createTypeScriptProject(): Project {
  const tsConfigFilePath = ['tsconfig.base.json', 'tsconfig.json']
    .map((fileName) => join(workspaceRoot, fileName))
    .find(existsSync);

  return new Project({ tsConfigFilePath, skipAddingFilesFromTsConfig: true });
}

export function assertPackageResolvable(
  typeScriptProject: Project,
  packageName: string,
): void {
  const { resolvedModule } = ts.resolveModuleName(
    packageName,
    toPosixPath(join(workspaceRoot, 'package.json')),
    typeScriptProject.getCompilerOptions(),
    ts.sys,
  );

  if (
    !resolvedModule ||
    !isPathInsidePackage(resolvedModule.resolvedFileName, packageName)
  ) {
    throw new Error(
      `TypeScript cannot resolve "${packageName}" from node_modules. Run npm install and check moduleResolution in tsconfig.base.json.`,
    );
  }
}
