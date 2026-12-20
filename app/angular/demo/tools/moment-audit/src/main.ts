// tools/moment-audit/src/main.ts
// Usage: nx run moment-audit:scan [--apps] [--libs] [--path=libs/shared/ui] [--details] [--patterns]
//        extras: [--sort=name] [--packages=moment,moment-timezone]    help: --usage
import { createProjectGraphAsync } from '@nx/devkit';
import { resolve } from 'node:path';
import {
  analyzeProject,
  assertPackageResolvable,
  createTypeScriptProject,
  findProjectsUsingPackages,
  findRelatedPackageNames,
  sortProjectUsages,
} from './analysis';
import type { SortBy } from './analysis';
import {
  printHelp,
  printProjectUsages,
  printTotal,
  printUsagePatterns,
} from './console-report';

function readFlag(args: string[], flagName: string): string | undefined {
  return args.find((arg) => arg.startsWith(`--${flagName}=`))?.split('=')[1];
}

const KNOWN_OPTIONS = [
  'path',
  'packages',
  'package',
  'sort',
  'apps',
  'libs',
  'details',
  'patterns',
  'usage',
  'help',
];

// A typo such as --detail should fail loudly, not be ignored
function assertKnownOptions(args: string[]): void {
  const unknownOptions = args
    .filter((arg) => arg.startsWith('-'))
    .filter(
      (arg) =>
        !KNOWN_OPTIONS.includes(arg.replace(/^--?/, '').split('=')[0]) &&
        arg !== '-h',
    );

  if (unknownOptions.length > 0) {
    throw new Error(
      `Unknown option: ${unknownOptions.join(', ')}. Run with --usage to see the options.`,
    );
  }
}

function readArguments() {
  const args = process.argv.slice(2);
  assertKnownOptions(args);
  const pathArgument =
    readFlag(args, 'path') ?? args.find((arg) => !arg.startsWith('--')); // --path=x or just x
  const packagesArgument =
    readFlag(args, 'packages') ??
    readFlag(args, 'package') ??
    'moment,moment-timezone';

  return {
    packageNames: packagesArgument.split(','),
    absolutePathFilter:
      pathArgument && resolve(process.cwd(), pathArgument).replace(/\\/g, '/'),
    sortBy: (readFlag(args, 'sort') === 'name' ? 'name' : 'usages') as SortBy,
    onlyApps: args.includes('--apps'),
    onlyLibs: args.includes('--libs'),
    showDetails: args.includes('--details') || pathArgument !== undefined, // a path always gives the detailed view
    showPatterns: args.includes('--patterns'),
    showHelp:
      args.includes('--usage') ||
      args.includes('--help') ||
      args.includes('-h'),
  };
}

async function main(): Promise<void> {
  const {
    packageNames,
    absolutePathFilter,
    sortBy,
    onlyApps,
    onlyLibs,
    showDetails,
    showPatterns,
    showHelp,
  } = readArguments();

  if (showHelp) {
    printHelp();
    return;
  }

  const projectGraph = await createProjectGraphAsync();
  const typeScriptProject = createTypeScriptProject();

  // Only packages that some project actually depends on (moment-timezone may not be installed everywhere)
  const analyzedPackageNames = packageNames.filter(
    (packageName) =>
      findProjectsUsingPackages(projectGraph, [packageName]).length > 0,
  );
  if (analyzedPackageNames.length === 0) {
    console.log(
      `moment-audit: no project in the Nx graph depends on: ${packageNames.join(', ')}. Nothing to migrate.`,
    );
    return;
  }
  analyzedPackageNames.forEach((packageName) =>
    assertPackageResolvable(typeScriptProject, packageName),
  ); // fail loudly instead of false zeros

  const relatedPackageNames = findRelatedPackageNames(
    projectGraph,
    analyzedPackageNames,
  );
  const options = {
    packageNames: analyzedPackageNames,
    relatedPackageNames,
    absolutePathFilter,
    includeNotes: showDetails,
  };

  const matchesAppsLibsFlags = (projectName: string): boolean => {
    const type = projectGraph.nodes[projectName].type;
    return (
      (!onlyApps && !onlyLibs) ||
      (onlyApps && type === 'app') ||
      (onlyLibs && type === 'lib')
    );
  };

  const projectUsages = sortProjectUsages(
    findProjectsUsingPackages(projectGraph, [
      ...analyzedPackageNames,
      ...relatedPackageNames,
    ])
      .filter(matchesAppsLibsFlags)
      .map((projectName) =>
        analyzeProject(projectGraph, typeScriptProject, projectName, options),
      )
      .filter(
        (usage) =>
          !absolutePathFilter ||
          usage.usages.length > 0 ||
          usage.importingFileCount > 0 ||
          usage.notes.length > 0,
      ), // with a path, show only projects with something in that path
    sortBy,
  );

  printProjectUsages(projectUsages, analyzedPackageNames, showDetails);
  printTotal(projectUsages);
  if (showPatterns) printUsagePatterns(projectUsages);
}

main().catch((error: Error) => {
  console.error(`\nmoment-audit stopped: ${error.message}`);
  process.exit(1);
});
