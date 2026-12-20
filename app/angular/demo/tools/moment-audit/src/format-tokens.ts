const MOMENT_TO_ANGULAR_TOKENS: Record<string, string> = {
  YYYY: 'yyyy',
  YY: 'yy',
  MMMM: 'MMMM',
  MMM: 'MMM',
  MM: 'MM',
  M: 'M',
  DD: 'dd',
  D: 'd',
  dddd: 'EEEE',
  ddd: 'EEE',
  HH: 'HH',
  H: 'H',
  hh: 'hh',
  h: 'h',
  mm: 'mm',
  m: 'm',
  ss: 'ss',
  s: 's',
  A: 'a',
};

const MOMENT_FORMAT_PARTS =
  /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|m|ss|s|A|[A-Za-z]+/g;

export type FormatConversion =
  | { angularPattern: string }
  | { unsupportedTokens: string[] };

export function toAngularDatePattern(momentFormat: string): FormatConversion {
  const unsupportedTokens: string[] = [];

  const angularPattern = momentFormat.replace(
    MOMENT_FORMAT_PARTS,
    (part: string, bracketedText?: string) => {
      if (bracketedText !== undefined) {
        return `'${bracketedText.replace(/'/g, "''")}'`;
      }
      const angularToken = MOMENT_TO_ANGULAR_TOKENS[part];
      if (angularToken === undefined) {
        unsupportedTokens.push(part);
        return part;
      }
      return angularToken;
    },
  );

  return unsupportedTokens.length > 0
    ? { unsupportedTokens: [...new Set(unsupportedTokens)] }
    : { angularPattern };
}
