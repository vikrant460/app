import type {
  Exposure,
  MomentFileReport,
  Reference,
  Report,
  Usage,
} from '../report';

export const TYPES_ONLY_TEXT = 'imports moment, no calls (types only)';

export const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

export const locationOf = (filePath: string, line: number): string =>
  `${filePath}:${line}`;

export function filesWithMomentText({ files }: Report): string {
  const callCount = files.reduce((sum, file) => sum + file.usages.length, 0);
  return `${files.length} (${plural(callCount, 'moment call')})`;
}

export const momentCallText = (
  { importsMoment }: MomentFileReport,
  { pattern }: Usage,
): string =>
  importsMoment ? pattern : `${pattern} (moment comes from another project)`;

export const couldBeAffectedText = (
  projectName: string,
  { dependentCount }: Exposure,
): string =>
  `${plural(dependentCount, 'project')} (everything that uses ${projectName})`;

export const reallyAffectedText = ({ importers }: Exposure): string =>
  importers.length === 0
    ? 'no other project'
    : `${plural(importers.length, 'project')} import this file`;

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
