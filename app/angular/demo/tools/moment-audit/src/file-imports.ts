import { SyntaxKind, ts } from 'ts-morph';
import type { ImportDeclaration, SourceFile, Symbol } from 'ts-morph';

interface ImportedFrom {
  line: number;
  names: string[];
}

type RecordImport = (
  symbol: Symbol | undefined,
  name: string,
  line: number,
) => void;

function resolveOriginalSymbol(symbol: Symbol | undefined): Symbol | undefined {
  return symbol?.hasFlags(ts.SymbolFlags.Alias)
    ? symbol.getAliasedSymbol()
    : symbol;
}

function createImportRecorder(
  importedFrom: Map<string, ImportedFrom>,
  targetFilePaths: Set<string>,
): RecordImport {
  return (symbol, name, line) =>
    resolveOriginalSymbol(symbol)
      ?.getDeclarations()
      .forEach((declaration) => {
        const path = declaration.getSourceFile().getFilePath();
        if (!targetFilePaths.has(path)) return;
        const entry = importedFrom.get(path) ?? { line, names: [] };
        if (!entry.names.includes(name)) entry.names.push(name);
        importedFrom.set(path, entry);
      });
}

function recordImportDeclaration(
  declaration: ImportDeclaration,
  record: RecordImport,
): void {
  const line = declaration.getStartLineNumber();

  declaration
    .getNamedImports()
    .forEach((named) =>
      record(
        (named.getAliasNode() ?? named.getNameNode()).getSymbol(),
        named.getName(),
        line,
      ),
    );
  record(declaration.getDefaultImport()?.getSymbol(), 'default', line);

  const namespaceName = declaration.getNamespaceImport()?.getText();
  if (!namespaceName) return;
  declaration
    .getSourceFile()
    .getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)
    .filter((access) => access.getExpression().getText() === namespaceName)
    .forEach((access) =>
      record(
        access.getNameNode().getSymbol(),
        `${namespaceName}.${access.getName()}`,
        line,
      ),
    );
}

function isProjectImport(declaration: ImportDeclaration): boolean {
  const resolvedFile = declaration.getModuleSpecifierSourceFile();
  return resolvedFile !== undefined && !resolvedFile.isInNodeModules();
}

export function findImportsOfFiles(
  sourceFile: SourceFile,
  targetFilePaths: Set<string>,
): Map<string, ImportedFrom> {
  const importedFrom = new Map<string, ImportedFrom>();
  const record = createImportRecorder(importedFrom, targetFilePaths);

  sourceFile
    .getImportDeclarations()
    .filter(isProjectImport)
    .forEach((declaration) => recordImportDeclaration(declaration, record));

  return importedFrom;
}
