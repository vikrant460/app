// tools/moment-audit/src/console-report.ts
// Console output only: no analysis in this file.
import {
  countUsagesByPattern,
  countUsagesInCode,
  countUsagesInTests,
} from './analysis';
import type { ProjectUsage } from './analysis';
import { isTestFile } from './file-helpers';

const NAME_WIDTH = 50;
const NUMBER_WIDTH = 7;
const DETAIL_INDENT = '      ';

const formatColumns = (name: string, ...numbers: (string | number)[]): string =>
  name.padEnd(NAME_WIDTH) +
  numbers.map((value) => String(value).padStart(NUMBER_WIDTH)).join('');

const testMark = (filePath: string): string =>
  isTestFile(filePath) ? '  (test)' : '';

// A short note at the end of a row, only when something needs explaining
function describeRow({
  directPackages,
  relatedPackages,
  usages,
  importingFileCount,
  notes,
}: ProjectUsage): string {
  if (directPackages.length === 0)
    return `  <- no direct usage, but uses ${relatedPackages.join(', ')} (needs moment)`;
  if (usages.length > 0) return '';
  if (importingFileCount > 0)
    return '  <- imports it, but no API usage found (types, date adapter or constants only)';
  return notes.length > 0
    ? ''
    : '  <- Nx says it depends on it, but nothing found here. Do not trust this 0';
}

function printSection(title: string, lines: string[]): void {
  if (lines.length === 0) return;
  console.log(`${DETAIL_INDENT}${title} (${lines.length})`);
  lines.forEach((line) => console.log(`${DETAIL_INDENT}  ${line}`));
}

// Detailed view: what this project depends on, and what to look at before migrating it
function printDetails({
  directPackages,
  relatedPackages,
  usages,
  notes,
}: ProjectUsage): void {
  const noteLines = (kind: string) =>
    notes
      .filter((note) => note.kind === kind)
      .map(
        (note) =>
          `${note.filePath}:${note.line}  ${note.text}${testMark(note.filePath)}`,
      );

  console.log(
    `${DETAIL_INDENT}uses moment directly:               ${directPackages.join(', ') || 'no'}`,
  );
  console.log(
    `${DETAIL_INDENT}uses packages that need moment:     ${relatedPackages.join(', ') || 'no'}`,
  );

  printSection(
    'Direct usage',
    usages.map(
      (usage) =>
        `${usage.filePath}:${usage.line}  ${usage.pattern}${testMark(usage.filePath)}`,
    ),
  );
  printSection(
    'Material / related package imports',
    noteLines('related-package'),
  );
  printSection(
    'Moment types in code (values passed between code)',
    noteLines('moment-type'),
  );
  printSection(
    'Needs care when migrating',
    usages
      .filter((usage) => usage.careReasons.length > 0)
      .map(
        (usage) =>
          `${usage.filePath}:${usage.line}  ${usage.pattern}  ->  ${usage.careReasons.join('; ')}`,
      ),
  );
}

function printGroup(
  title: string,
  projectUsages: ProjectUsage[],
  showDetails: boolean,
): void {
  if (projectUsages.length === 0) return;

  console.log(
    `\n${formatColumns(`${title} (${projectUsages.length})`, 'code', 'tests', 'files')}`,
  );
  projectUsages.forEach((projectUsage) => {
    const hasDirectUsage = projectUsage.directPackages.length > 0;
    const numbers = hasDirectUsage
      ? [
          countUsagesInCode(projectUsage),
          countUsagesInTests(projectUsage),
          projectUsage.importingFileCount,
        ]
      : ['-', '-', '-'];

    console.log(
      `  ${formatColumns(projectUsage.projectName, ...numbers)}${describeRow(projectUsage)}`,
    );
    if (showDetails) printDetails(projectUsage);
  });
}

export function printProjectUsages(
  projectUsages: ProjectUsage[],
  packageNames: string[],
  showDetails: boolean,
): void {
  const ofType = (type: string) =>
    projectUsages.filter((usage) => usage.projectType === type);
  const otherProjects = projectUsages.filter(
    (usage) => usage.projectType !== 'app' && usage.projectType !== 'lib',
  );

  console.log(
    `${packageNames.join(' + ')} usage, ${projectUsages.length} projects`,
  );
  console.log(
    'code = usages in app code, tests = usages in spec files, files = files importing it, - = no direct usage',
  );

  printGroup('APPS', ofType('app'), showDetails);
  printGroup('LIBS', ofType('lib'), showDetails);
  printGroup('OTHER (e2e etc.)', otherProjects, showDetails);
}

export function printTotal(projectUsages: ProjectUsage[]): void {
  const allUsages = projectUsages.flatMap(
    (projectUsage) => projectUsage.usages,
  );
  const filesImporting = projectUsages.reduce(
    (sum, projectUsage) => sum + projectUsage.importingFileCount,
    0,
  );
  const inTests = allUsages.filter((usage) => usage.isTestFile).length;

  console.log(
    `\nTotal: ${allUsages.length} usages (${allUsages.length - inTests} in code, ${inTests} in tests) in ${filesImporting} files`,
  );
}

export function printHelp(): void {
  console.log(`moment-audit: find moment usage in the Nx workspace

Usage:
  nx run moment-audit:scan [options]

Options:
  --apps                 only apps
  --libs                 only libs
  --path=<path>          only this lib, app, folder or file (gives the detailed view)
  --details              detailed view for every project listed
  --patterns             also list usage patterns, e.g. moment().add().format()
  --sort=name            alphabetical order (default: most usages in code first)
  --packages=a,b         packages to count (default: moment,moment-timezone)
  --usage                show this help (use --usage with nx, because nx handles --help itself)

Examples:
  nx run moment-audit:scan                           all apps and libs
  nx run moment-audit:scan --libs                    libs only
  nx run moment-audit:scan --path=libs/shared/ui     one lib in detail
  nx run moment-audit:scan --apps --details          every app in detail
  nx run moment-audit:scan --patterns                add the usage-pattern list`);
}

// Only printed when asked: --patterns
export function printUsagePatterns(projectUsages: ProjectUsage[]): void {
  console.log(
    '\nUsage patterns (one usage = one expression, e.g. moment().add(1).format() counts once)',
  );
  countUsagesByPattern(
    projectUsages.flatMap((projectUsage) => projectUsage.usages),
  ).forEach(([pattern, count]) => {
    console.log(`  ${String(count).padStart(5)}  ${pattern}`);
  });
}
