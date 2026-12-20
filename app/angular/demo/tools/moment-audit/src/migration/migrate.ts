import { resolve } from 'node:path';
import { Node, SyntaxKind } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import {
  assertPackageResolvable,
  createTypeScriptProject,
  findPackageChains,
} from '../analysis';
import { convertChain } from './migration-rules';
import type { Replacement, RuleContext } from './migration-rules';

const PACKAGE_NAMES = ['moment', 'moment-timezone'];

interface PlannedReplacement {
  node: Node;
  line: number;
  before: string;
  replacement: Replacement;
}

interface Warning {
  line: number;
  message: string;
}

function planFileMigration(sourceFile: SourceFile, context: RuleContext) {
  const planned: PlannedReplacement[] = [];
  const warnings: Warning[] = [];

  findPackageChains(sourceFile, PACKAGE_NAMES).forEach((chain) => {
    const line = chain.outermostCall.getStartLineNumber();
    const result = convertChain(chain, context);

    if ('warning' in result) {
      warnings.push({ line, message: result.warning });
    } else {
      planned.push({
        node: chain.outermostCall,
        line,
        before: chain.outermostCall.getText(),
        replacement: result.replacement,
      });
    }
  });

  return { planned, warnings };
}

function applyReplacements(
  sourceFile: SourceFile,
  planned: PlannedReplacement[],
): void {
  [...planned]
    .sort((a, b) => b.node.getStart() - a.node.getStart())
    .forEach(({ node, replacement }) => {
      if (!node.wasForgotten()) node.replaceWithText(replacement.text);
    });

  const importsNeeded = new Set(
    planned.map(
      ({ replacement }) =>
        `${replacement.importFrom}|${replacement.importName}`,
    ),
  );
  importsNeeded.forEach((entry) => {
    const [moduleSpecifier, name] = entry.split('|');
    const alreadyImported = sourceFile
      .getImportDeclarations()
      .some(
        (declaration) =>
          declaration.getModuleSpecifierValue() === moduleSpecifier &&
          declaration
            .getNamedImports()
            .some((named) => named.getName() === name),
      );
    if (!alreadyImported) {
      sourceFile.addImportDeclaration({
        moduleSpecifier,
        namedImports: [name],
      });
    }
  });
}

function removeUnusedMomentImports(sourceFile: SourceFile): void {
  sourceFile
    .getImportDeclarations()
    .filter((declaration) =>
      PACKAGE_NAMES.includes(declaration.getModuleSpecifierValue()),
    )
    .forEach((declaration) => {
      const localNames = [
        declaration.getDefaultImport()?.getText(),
        declaration.getNamespaceImport()?.getText(),
        ...declaration
          .getNamedImports()
          .map((named) => named.getAliasNode()?.getText() ?? named.getName()),
      ].filter((name): name is string => name !== undefined);

      const stillReferenced = sourceFile
        .getDescendantsOfKind(SyntaxKind.Identifier)
        .some(
          (identifier) =>
            localNames.includes(identifier.getText()) &&
            !identifier.getFirstAncestorByKind(SyntaxKind.ImportDeclaration),
        );

      if (!stillReferenced) declaration.remove();
    });
}

function main(): void {
  const args = process.argv.slice(2);
  const filePaths = args.filter((arg) => !arg.startsWith('--'));
  const shouldWrite = args.includes('--write');
  const allowPartial = args.includes('--partial');
  const context: RuleContext = {
    assumeIsoStrings: args.includes('--assume-iso-strings'),
  };

  if (filePaths.length === 0) {
    throw new Error(
      'Pass at least one file: node dist/tools/moment-audit/migrate.js <file.ts> [--write] [--partial] [--assume-iso-strings]',
    );
  }

  const project = createTypeScriptProject();
  PACKAGE_NAMES.forEach((name) => assertPackageResolvable(project, name));

  filePaths.forEach((filePath) => {
    const sourceFile = project.addSourceFileAtPath(
      resolve(process.cwd(), filePath),
    );
    const { planned, warnings } = planFileMigration(sourceFile, context);

    console.log(`\n${filePath}`);
    planned.forEach(({ line, before, replacement }) =>
      console.log(`  line ${line}: ${before}\n         -> ${replacement.text}`),
    );
    warnings.forEach(({ line, message }) =>
      console.warn(`  WARNING line ${line}: ${message}`),
    );

    const canWrite = warnings.length === 0 || allowPartial;
    if (!shouldWrite) return console.log('  (dry run, nothing written)');
    if (!canWrite)
      return console.log('  not written: fix the warnings or use --partial');

    applyReplacements(sourceFile, planned);
    removeUnusedMomentImports(sourceFile);
    sourceFile.saveSync();
    console.log(
      `  written (${planned.length} replaced, ${warnings.length} left for review)`,
    );
  });
}

try {
  main();
} catch (error) {
  console.error(`\nmoment-migrate stopped: ${(error as Error).message}`);
  process.exit(1);
}
