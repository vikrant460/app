import { Node } from 'ts-morph';
import type { CallExpression } from 'ts-morph';
import { toAngularDatePattern } from '../format-tokens';

export interface RuleContext {
  assumeIsoStrings: boolean;
}

export interface ChainToMigrate {
  calls: CallExpression[];
  apis: string[];
}

export interface Replacement {
  text: string;
  importName: string;
  importFrom: string;
}

export type RuleResult = { replacement: Replacement } | { warning: string };

const ISO_DATE_LITERAL =
  /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

function describeInputAsDateExpression(
  createCall: CallExpression,
  { assumeIsoStrings }: RuleContext,
): string | { warning: string } {
  const inputs = createCall.getArguments();
  if (inputs.length === 0) return 'new Date()';
  if (inputs.length > 1) {
    return { warning: 'moment() is called with a parse format or options' };
  }

  const input = inputs[0];
  const inputType = input.getType();
  if (inputType.getText() === 'Date' || inputType.isNumber()) {
    return input.getText();
  }
  if (
    Node.isStringLiteral(input) &&
    ISO_DATE_LITERAL.test(input.getLiteralValue())
  ) {
    return input.getText();
  }
  if (inputType.isString() && assumeIsoStrings) return input.getText();
  if (inputType.isString()) {
    return {
      warning:
        'input is a string that may not be ISO-8601 (moment guesses the format, Angular does not). Verify, or run with --assume-iso-strings',
    };
  }
  return { warning: `input of type ${inputType.getText()} is not supported` };
}

function convertFormatChain(
  chain: ChainToMigrate,
  context: RuleContext,
): RuleResult {
  const [createCall, formatCall] = chain.calls;
  const [formatArgument] = formatCall.getArguments();

  if (!formatArgument || !Node.isStringLiteral(formatArgument)) {
    return { warning: 'format pattern is missing or not a string literal' };
  }

  const conversion = toAngularDatePattern(formatArgument.getLiteralValue());
  if ('unsupportedTokens' in conversion) {
    return {
      warning: `format tokens without a safe Angular equivalent: ${conversion.unsupportedTokens.join(', ')}`,
    };
  }

  const dateExpression = describeInputAsDateExpression(createCall, context);
  if (typeof dateExpression !== 'string') return dateExpression;

  const escapedPattern = conversion.angularPattern
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");

  return {
    replacement: {
      text: `formatDate(${dateExpression}, '${escapedPattern}', 'en-US')`,
      importName: 'formatDate',
      importFrom: '@angular/common',
    },
  };
}

const RULES_BY_PATTERN: Record<
  string,
  (chain: ChainToMigrate, context: RuleContext) => RuleResult
> = {
  'moment().format()': convertFormatChain,
};

const MOMENT_DOCS = 'https://momentjs.com/docs/#/';
const DOCS_PATH_BY_METHOD: Record<string, string> = {
  format: 'displaying/format/',
  add: 'manipulating/add/',
  subtract: 'manipulating/subtract/',
  startOf: 'manipulating/start-of/',
  endOf: 'manipulating/end-of/',
  isBefore: 'query/is-before/',
  isAfter: 'query/is-after/',
  isSame: 'query/is-same/',
  isBetween: 'query/is-between/',
  isValid: 'parsing/is-valid/',
  diff: 'displaying/difference/',
  fromNow: 'displaying/fromnow/',
  duration: 'durations/',
  utc: 'parsing/utc/',
};

function docsLinkFor(apis: string[]): string {
  const method = apis
    .map((api) => api.replace(/^[^.]*\./, '').replace(/\(\)$/, ''))
    .find((name) => DOCS_PATH_BY_METHOD[name]);
  return `${MOMENT_DOCS}${method ? DOCS_PATH_BY_METHOD[method] : ''}`;
}

export function convertChain(
  chain: ChainToMigrate,
  context: RuleContext,
): RuleResult {
  const pattern = chain.apis.join('');
  const rule = RULES_BY_PATTERN[pattern];

  const result = rule
    ? rule(chain, context)
    : { warning: `no automatic replacement for ${pattern}` };

  return 'warning' in result
    ? {
        warning: `${result.warning}. Review manually: ${docsLinkFor(chain.apis)}`,
      }
    : result;
}
