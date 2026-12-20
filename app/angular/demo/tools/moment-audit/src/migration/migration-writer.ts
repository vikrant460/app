import { SyntaxKind } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import type { FileMigrationPlan } from './migration-plan';

function replaceMigratedExpressions(
  sourceFile: SourceFile,
  plan: FileMigrationPlan,
): void {
  [...plan.replacements]
    .sort((a, b) => b.start - a.start)
    .forEach(({ start, end, replacement }) =>
      sourceFile.replaceText([start, end], replacement.text),
    );
}

function addNeededImports(
  sourceFile: SourceFile,
  plan: FileMigrationPlan,
): void {
  const neededImports = new Map<string, Set<string>>();
  plan.replacements.forEach(({ replacement }) => {
    const names = neededImports.get(replacement.importFrom) ?? new Set();
    neededImports.set(
      replacement.importFrom,
      names.add(replacement.importName),
    );
  });

  neededImports.forEach((names, moduleSpecifier) => {
    const existingNames = sourceFile
      .getImportDeclarations()
      .filter(
        (declaration) =>
          declaration.getModuleSpecifierValue() === moduleSpecifier,
      )
      .flatMap((declaration) =>
        declaration.getNamedImports().map((named) => named.getName()),
      );

    const missingNames = [...names].filter(
      (name) => !existingNames.includes(name),
    );
    if (missingNames.length > 0) {
      sourceFile.addImportDeclaration({
        moduleSpecifier,
        namedImports: missingNames,
      });
    }
  });
}

function removeUnusedPackageImports(
  sourceFile: SourceFile,
  packageNames: string[],
): void {
  sourceFile
    .getImportDeclarations()
    .filter((declaration) =>
      packageNames.includes(declaration.getModuleSpecifierValue()),
    )
    .forEach((declaration) => {
      const importedNames = [
        declaration.getDefaultImport()?.getText(),
        declaration.getNamespaceImport()?.getText(),
        ...declaration
          .getNamedImports()
          .map((named) => named.getAliasNode()?.getText() ?? named.getName()),
      ].filter((name): name is string => name !== undefined);

      const isStillUsed = sourceFile
        .getDescendantsOfKind(SyntaxKind.Identifier)
        .some(
          (identifier) =>
            importedNames.includes(identifier.getText()) &&
            !identifier.getFirstAncestorByKind(SyntaxKind.ImportDeclaration),
        );

      if (!isStillUsed) declaration.remove();
    });
}

export function writeFileMigration(
  sourceFile: SourceFile,
  plan: FileMigrationPlan,
  packageNames: string[],
): void {
  replaceMigratedExpressions(sourceFile, plan);
  addNeededImports(sourceFile, plan);
  removeUnusedPackageImports(sourceFile, packageNames);
  sourceFile.saveSync();
}
