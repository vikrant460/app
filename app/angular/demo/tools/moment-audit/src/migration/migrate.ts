import { relative, resolve } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import { assertPackageResolvable, createTypeScriptProject } from '../analysis';
import { planFileMigration } from './migration-plan';
import { printFilePlan } from './migration-report';
import type { WriteOutcome } from './migration-report';
import { writeFileMigration } from './migration-writer';

const PACKAGE_NAMES = ['moment', 'moment-timezone'];
const USAGE =
  'Usage: migrate <file.ts> [more files] (--dry-run | --write) [--partial] [--assume-iso-strings]';
const SUPPORTED_FLAGS = [
  '--dry-run',
  '--write',
  '--partial',
  '--assume-iso-strings',
];
function readArguments() {
  const args = process.argv.slice(2);
  const unknownFlags = args.filter(
    (arg) => arg.startsWith('--') && !SUPPORTED_FLAGS.includes(arg),
  );
  if (unknownFlags.length > 0) {
    throw new Error(`Unknown option: ${unknownFlags.join(', ')}. ${USAGE}`);
  }

  const isDryRun = args.includes('--dry-run');
  const shouldWrite = args.includes('--write');
  if (isDryRun === shouldWrite) {
    throw new Error(`Pass exactly one of --dry-run or --write. ${USAGE}`);
  }
  const filePaths = args.filter((arg) => !arg.startsWith('--'));
  if (filePaths.length === 0)
    throw new Error(`Pass at least one file. ${USAGE}`);

  return {
    filePaths,
    shouldWrite,
    allowPartial: args.includes('--partial'),
    context: { assumeIsoStrings: args.includes('--assume-iso-strings') },
  };
}

function main(): void {
  const { filePaths, shouldWrite, allowPartial, context } = readArguments();

  const project = createTypeScriptProject();
  PACKAGE_NAMES.forEach((name) => assertPackageResolvable(project, name));

  filePaths.forEach((filePath) => {
    const sourceFile = project.addSourceFileAtPath(
      resolve(process.cwd(), filePath),
    );
    const plan = planFileMigration(sourceFile, PACKAGE_NAMES, context);

    const hasBlockingWarnings = plan.warnings.length > 0 && !allowPartial;
    const outcome: WriteOutcome = !shouldWrite
      ? 'dry-run'
      : hasBlockingWarnings || plan.replacements.length === 0
        ? 'blocked-by-warnings'
        : 'written';

    if (outcome === 'written') {
      writeFileMigration(sourceFile, plan, PACKAGE_NAMES);
    }
    printFilePlan(relative(workspaceRoot, plan.filePath), plan, outcome);
  });
}

try {
  main();
} catch (error) {
  console.error(`\nmoment-migrate stopped: ${(error as Error).message}`);
  process.exit(1);
}
