import type {
  Exposure,
  MomentFileReport,
  Reference,
  Report,
  Usage,
  UsageSummary,
} from '../report';

export const TYPES_ONLY_TEXT = 'imports moment, no calls (types only)';

export const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

export const locationOf = (filePath: string, line: number): string =>
  `${filePath}:${line}`;

export function filesWithMomentText({ files }: Report): string {
  const callCount = files.reduce((sum, file) => sum + file.usages.length, 0);
  return `${files.length} (${plural(callCount, 'moment step')})`;
}

export const momentCallText = (
  { importsMoment }: MomentFileReport,
  { pattern, method }: Usage,
): string => {
  const isConstructor = !method || method.startsWith('moment');
  const label = isConstructor ? pattern : `.${method}()`;
  return importsMoment ? label : `${label} (moment comes from another project)`;
};

export const couldBeAffectedText = (
  projectName: string,
  { dependentCount }: Exposure,
): string =>
  dependentCount === 0
    ? `none (no other project depends on ${projectName})`
    : `${plural(dependentCount, 'other project')} (any change in ${projectName} can affect them)`;

export const reallyAffectedText = ({ importers }: Exposure): string =>
  importers.length === 0
    ? 'none (no other project imports this file directly)'
    : `${plural(importers.length, 'other project')} import this file directly`;

export function suggestionText({
  importers,
  dependentCount,
}: Exposure): string | undefined {
  const neverUseCount = dependentCount - importers.length;
  if (importers.length === 0 || neverUseCount <= 0) return undefined;

  const movers =
    importers.length === 1
      ? 'the project that imports it'
      : `the ${importers.length} projects that import it`;
  return `Move it into ${movers}. The other ${plural(neverUseCount, 'project')} would no longer be affected.`;
}

export const importText = ({ importedNames }: Reference): string =>
  `imports ${importedNames.join(', ')}`;

export const momentCallInUserText = ({ pattern }: Usage): string =>
  `calls moment: ${pattern}`;
export const usageSummaryTitle = ({ method }: UsageSummary): string =>
  method.startsWith('moment') ? 'moment()' : `.${method}()`;

export const usageSummaryLine = ({ count, files }: UsageSummary): string =>
  `${plural(count, 'call')} in ${plural(files, 'file')}`;

export const constructionsLine = (summary: UsageSummary): string => {
  const places = plural(summary.count, 'place');
  const files = plural(summary.files, 'file');
  const isOne = summary.count === 1;
  return summary.method === 'moment(value)'
    ? `${places} in ${files} ${isOne ? 'turns' : 'turn'} an existing date or string into a moment`
    : `${places} in ${files} ${isOne ? 'creates' : 'create'} a moment for "now"`;
};
