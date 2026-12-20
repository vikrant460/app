// tools/moment-audit/src/migration-notes.ts
// Extra facts about a file that matter for a safe migration (only computed for the detailed view).
import { workspaceRoot } from '@nx/devkit';
import { SyntaxKind } from 'ts-morph';
import type { SourceFile, TypeReferenceNode } from 'ts-morph';
import { relative } from 'node:path';
import { findOwningPackage } from './file-helpers';

export interface MigrationNote {
  kind: 'related-package' | 'moment-type';
  filePath: string;
  line: number;
  text: string;
}

// Imports of packages that need moment, e.g. @angular/material-moment-adapter
export function findRelatedPackageReferences(
  sourceFile: SourceFile,
  relatedPackageNames: string[],
): MigrationNote[] {
  const filePath = relative(workspaceRoot, sourceFile.getFilePath());

  return sourceFile.getImportDeclarations().flatMap((importDeclaration) => {
    const resolvedFile = importDeclaration.getModuleSpecifierSourceFile();
    const relatedPackage =
      resolvedFile &&
      findOwningPackage(resolvedFile.getFilePath(), relatedPackageNames);
    if (!relatedPackage) return [];

    const importedNames = [
      importDeclaration.getDefaultImport()?.getText(),
      importDeclaration.getNamespaceImport()?.getText(),
      ...importDeclaration
        .getNamedImports()
        .map((namedImport) => namedImport.getName()),
    ].filter((name): name is string => name !== undefined);

    return [
      {
        kind: 'related-package' as const,
        filePath,
        line: importDeclaration.getStartLineNumber(),
        text: `${relatedPackage}: ${importedNames.join(', ')}`,
      },
    ];
  });
}

// Places where a Moment value is declared as a type: other code has to pass or receive moment values here
const TYPE_CONTEXT_BY_KIND = new Map<SyntaxKind, string>([
  [SyntaxKind.Parameter, 'parameter'],
  [SyntaxKind.PropertyDeclaration, 'property'],
  [SyntaxKind.PropertySignature, 'property'],
  [SyntaxKind.VariableDeclaration, 'variable'],
]);

function isTypeFromPackages(
  typeReference: TypeReferenceNode,
  packageNames: string[],
): boolean {
  const type = typeReference.getType();
  return [type.getSymbol(), type.getAliasSymbol()].some((symbol) =>
    symbol
      ?.getDeclarations()
      .some((declaration) =>
        findOwningPackage(
          declaration.getSourceFile().getFilePath(),
          packageNames,
        ),
      ),
  );
}

function describeTypeReference(typeReference: TypeReferenceNode): string {
  const owner = typeReference.getFirstAncestor((node) =>
    TYPE_CONTEXT_BY_KIND.has(node.getKind()),
  );
  if (!owner) return `type: ${typeReference.getText()}`;

  const firstLine = owner.getText().split('\n')[0].slice(0, 80);
  return `${TYPE_CONTEXT_BY_KIND.get(owner.getKind())}: ${firstLine}`;
}

export function findMomentTypeReferences(
  sourceFile: SourceFile,
  packageNames: string[],
): MigrationNote[] {
  const filePath = relative(workspaceRoot, sourceFile.getFilePath());

  return sourceFile
    .getDescendantsOfKind(SyntaxKind.TypeReference)
    .filter((typeReference) => isTypeFromPackages(typeReference, packageNames))
    .map((typeReference) => ({
      kind: 'moment-type' as const,
      filePath,
      line: typeReference.getStartLineNumber(),
      text: describeTypeReference(typeReference),
    }));
}
