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
import { assertListedMomentNamesExist } from './usage-checks';

const SUPPORTED_OPTIONS = [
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

function readFlagValue(args: string[], flagName: string): string | undefined {
  const prefix = `--${flagName}=`;
  return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function assertSupportedOptions(args: string[]): void {
  const unknownOptions = args
    .filter((arg) => arg.startsWith('-'))
    .filter(
      (arg) =>
        !SUPPORTED_OPTIONS.includes(arg.replace(/^--?/, '').split('=')[0]) &&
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
  assertSupportedOptions(args);

  const pathFilterArgument =
    readFlagValue(args, 'path') ?? args.find((arg) => !arg.startsWith('--'));
  const packagesArgument =
    readFlagValue(args, 'packages') ??
    readFlagValue(args, 'package') ??
    'moment,moment-timezone';

  return {
    packageNames: packagesArgument.split(','),
    absolutePathFilter:
      pathFilterArgument &&
      resolve(process.cwd(), pathFilterArgument).replace(/\\/g, '/'),
    sortBy: (readFlagValue(args, 'sort') === 'name'
      ? 'name'
      : 'usages') as SortBy,
    onlyApps: args.includes('--apps'),
    onlyLibs: args.includes('--libs'),
    showDetails: args.includes('--details') || pathFilterArgument !== undefined, // a path always gives the detailed view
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
  );
  assertListedMomentNamesExist(typeScriptProject);

  const relatedPackageNames = findRelatedPackageNames(
    projectGraph,
    analyzedPackageNames,
  );
  const analysisOptions = {
    packageNames: analyzedPackageNames,
    relatedPackageNames,
    absolutePathFilter,
    includeNotes: showDetails,
  };

  const matchesProjectTypeFilter = (projectName: string): boolean => {
    const projectType = projectGraph.nodes[projectName].type;
    return (
      (!onlyApps && !onlyLibs) ||
      (onlyApps && projectType === 'app') ||
      (onlyLibs && projectType === 'lib')
    );
  };

  const projectUsages = sortProjectUsages(
    findProjectsUsingPackages(projectGraph, [
      ...analyzedPackageNames,
      ...relatedPackageNames,
    ])
      .filter(matchesProjectTypeFilter)
      .map((projectName) =>
        analyzeProject(
          projectGraph,
          typeScriptProject,
          projectName,
          analysisOptions,
        ),
      )
      .filter(
        (projectUsage) =>
          !absolutePathFilter ||
          projectUsage.usages.length > 0 ||
          projectUsage.importingFileCount > 0 ||
          projectUsage.notes.length > 0,
      ),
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
