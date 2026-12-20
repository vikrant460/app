// tools/moment-audit/src/usage-checks.ts
// "Is this usage risky to migrate?" checks. Each check is one small function returning a reason or undefined.
// To add a new check: write a function like the ones below and add it to findCareReasons.
import { Node } from 'ts-morph';
import type { CallExpression } from 'ts-morph';

// Methods that change the existing moment value in place. js-joda and Intl return a new value instead.
const MUTATING_METHOD_NAMES = [
  'add', 'subtract', 'startOf', 'endOf', 'set', 'utc', 'local', 'tz',
  'year', 'month', 'date', 'hour', 'hours', 'minute', 'minutes', 'second', 'seconds',
  'millisecond', 'milliseconds', 'day', 'weekday',
];

// APIs whose behaviour is hard to reproduce exactly with js-joda or Intl
const CARE_API_NAMES = [
  'tz', 'utcOffset', 'zone', 'parseZone', 'locale', 'localeData', 'updateLocale', 'defineLocale',
  'fromNow', 'toNow', 'from', 'to', 'calendar', 'duration',
  'isoWeek', 'isoWeekday', 'week', 'weeks', 'weekYear', 'diff',
];

// moment().add(1) is safe (fresh value). date.add(1) changes `date` itself.
function describeInPlaceChange(chainCalls: CallExpression[], apis: string[]): string | undefined {
  const firstCall = chainCalls[0];
  const callee = firstCall.getExpression();
  const startsOnExistingValue = apis[0].startsWith('.');
  if (!startsOnExistingValue || !Node.isPropertyAccessExpression(callee)) return undefined;

  const methodName = callee.getName();
  const isSetter = firstCall.getArguments().length > 0 || ['utc', 'local'].includes(methodName);
  return MUTATING_METHOD_NAMES.includes(methodName) && isSetter
    ? `changes the existing value in place: .${methodName}()`
    : undefined;
}

// moment("2024-01-05") guesses the format. A migration must choose an explicit one.
function describeStringParsing(chainCalls: CallExpression[], apis: string[]): string | undefined {
  const parsesInput = apis[0] === 'moment()' || apis[0] === 'moment.utc()';
  const [onlyArgument, ...otherArguments] = chainCalls[0].getArguments();
  if (!parsesInput || !onlyArgument || otherArguments.length > 0) return undefined;

  const argumentType = onlyArgument.getType();
  return argumentType.isString() || argumentType.isStringLiteral() ? 'parses a string without a format' : undefined;
}

function describeCareApis(apis: string[]): string | undefined {
  const careApis = apis.filter(
    (api) => api === 'moment-timezone()' || CARE_API_NAMES.some((name) => api.endsWith(`.${name}()`))
  );
  return careApis.length > 0 ? `behaves differently in js-joda/Intl: ${[...new Set(careApis)].join(' ')}` : undefined;
}

export function findCareReasons(chainCalls: CallExpression[], apis: string[]): string[] {
  return [
    describeInPlaceChange(chainCalls, apis),
    describeStringParsing(chainCalls, apis),
    describeCareApis(apis),
  ].filter((reason): reason is string => reason !== undefined);
}
