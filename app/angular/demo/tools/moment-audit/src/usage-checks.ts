import { workspaceRoot } from '@nx/devkit';
import { Node } from 'ts-morph';
import type { CallExpression, Project, Type } from 'ts-morph';
import { join } from 'node:path';

const METHODS_THAT_ALWAYS_CHANGE_THE_VALUE = new Set([
  'add',
  'subtract',
  'startOf',
  'endOf',
  'set',
  'utc',
  'local',
]);

const GETTER_SETTER_METHODS = new Set([
  'year',
  'month',
  'date',
  'hour',
  'hours',
  'minute',
  'minutes',
  'second',
  'seconds',
  'millisecond',
  'milliseconds',
  'day',
  'weekday',
  'isoWeekday',
  'dayOfYear',
  'quarter',
  'week',
  'weeks',
  'isoWeek',
  'weekYear',
  'isoWeekYear',
  'utcOffset',
  'zone',
  'locale',
  'tz',
]);

const INSTANCE_METHODS_TO_REVIEW = new Set([
  'tz',
  'utcOffset',
  'zone',
  'locale',
  'localeData',
  'fromNow',
  'toNow',
  'from',
  'to',
  'calendar',
  'isoWeek',
  'isoWeekday',
  'week',
  'weeks',
  'weekYear',
  'diff',
]);

const STATIC_FUNCTIONS_TO_REVIEW = new Set([
  'tz',
  'parseZone',
  'locale',
  'localeData',
  'updateLocale',
  'defineLocale',
  'duration',
]);

const NAMES_ADDED_BY_MOMENT_TIMEZONE = new Set(['tz']);

export function assertListedMomentNamesExist(project: Project): void {
  const probeFile = project.createSourceFile(
    join(workspaceRoot, '__moment_api_probe__.ts'),
    [
      "import moment from 'moment';",
      "import 'moment-timezone';",
      'export type MomentInstance = moment.Moment;',
      'export const momentStatics = moment;',
    ].join('\n'),
    { overwrite: true },
  );

  const momentTimezoneImport = probeFile.getImportDeclarations()[1];
  const isMomentTimezoneInstalled =
    momentTimezoneImport.getModuleSpecifierSourceFile() !== undefined;

  const momentInstanceType = probeFile
    .getTypeAliasOrThrow('MomentInstance')
    .getType();
  const momentStaticsType = probeFile
    .getVariableDeclarationOrThrow('momentStatics')
    .getType();

  const findMissingNames = (
    typeToCheck: Type,
    listedNames: Iterable<string>,
    prefix: string,
  ): string[] =>
    [...listedNames]
      .filter(
        (name) =>
          isMomentTimezoneInstalled ||
          !NAMES_ADDED_BY_MOMENT_TIMEZONE.has(name),
      )
      .filter((name) => typeToCheck.getProperty(name) === undefined)
      .map((name) => `${prefix}.${name}`);

  const missingNames = [
    ...findMissingNames(
      momentInstanceType,
      [
        ...METHODS_THAT_ALWAYS_CHANGE_THE_VALUE,
        ...GETTER_SETTER_METHODS,
        ...INSTANCE_METHODS_TO_REVIEW,
      ],
      'Moment',
    ),
    ...findMissingNames(
      momentStaticsType,
      STATIC_FUNCTIONS_TO_REVIEW,
      'moment',
    ),
  ];

  project.removeSourceFile(probeFile);

  if (missingNames.length > 0) {
    throw new Error(
      `These names do not exist in the installed moment typings: ${[...new Set(missingNames)].join(', ')}. ` +
        'Fix the lists at the top of usage-checks.ts.',
    );
  }
}

function methodNameOf(api: string): string {
  return api.replace(/^[^.(]*\./, '').replace(/\(\)$/, '');
}

function describeValueChangedInPlace(
  chainCalls: CallExpression[],
  apis: string[],
): string | undefined {
  const firstCallInChain = chainCalls[0];
  const calledExpression = firstCallInChain.getExpression();
  const startsOnExistingMoment = apis[0].startsWith('.');
  if (
    !startsOnExistingMoment ||
    !Node.isPropertyAccessExpression(calledExpression)
  ) {
    return undefined;
  }

  const methodName = calledExpression.getName();
  const hasArgument = firstCallInChain.getArguments().length > 0;
  const changesExistingValue =
    METHODS_THAT_ALWAYS_CHANGE_THE_VALUE.has(methodName) ||
    (GETTER_SETTER_METHODS.has(methodName) && hasArgument);

  return changesExistingValue
    ? `changes the existing value in place: .${methodName}()`
    : undefined;
}

function describeStringParsedWithoutFormat(
  chainCalls: CallExpression[],
  apis: string[],
): string | undefined {
  const createsMomentFromInput =
    apis[0] === 'moment()' || apis[0] === 'moment.utc()';
  const [inputArgument, ...extraArguments] = chainCalls[0].getArguments();
  if (!createsMomentFromInput || !inputArgument || extraArguments.length > 0) {
    return undefined;
  }

  const inputType = inputArgument.getType();
  return inputType.isString() || inputType.isStringLiteral()
    ? 'parses a string without a format'
    : undefined;
}

function describeApisToReview(apis: string[]): string | undefined {
  const apisToReview = apis.filter((api) => {
    const namesToReview = api.startsWith('.')
      ? INSTANCE_METHODS_TO_REVIEW
      : STATIC_FUNCTIONS_TO_REVIEW;
    return api === 'moment-timezone()' || namesToReview.has(methodNameOf(api));
  });

  return apisToReview.length > 0
    ? `behaves differently in js-joda/Intl: ${[...new Set(apisToReview)].join(' ')}`
    : undefined;
}

export function findCareReasons(
  chainCalls: CallExpression[],
  apis: string[],
): string[] {
  return [
    describeValueChangedInPlace(chainCalls, apis),
    describeStringParsedWithoutFormat(chainCalls, apis),
    describeApisToReview(apis),
  ].filter((reason): reason is string => reason !== undefined);
}
