import type { MomentFileReport, Reference, Report } from '../report';
import type { OutputFormat } from './output-format';
import {
  TYPES_ONLY_TEXT,
  couldBeAffectedText,
  filesWithMomentText,
  importText,
  locationOf,
  momentCallInUserText,
  momentCallText,
  reallyAffectedText,
  suggestionText,
} from './wording';

type Row = string[];

const BLANK_ROW: Row = [];

function escapeCell(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function callRows(file: MomentFileReport): Row[] {
  if (file.usages.length === 0) {
    return [[file.filePath, TYPES_ONLY_TEXT]];
  }
  return file.usages.map((usage) => [
    locationOf(usage.filePath, usage.line),
    momentCallText(file, usage),
  ]);
}

function referenceRows(projectName: string, reference: Reference): Row[] {
  return [
    [
      projectName,
      locationOf(reference.filePath, reference.line),
      importText(reference),
    ],
    ...reference.momentCalls.map((call) => [
      projectName,
      locationOf(call.filePath, call.line),
      momentCallInUserText(call),
    ]),
  ];
}

function sharedCodeRows(file: MomentFileReport): Row[] {
  const { exposure, projectName } = file;
  if (!exposure) return [];

  const suggestion = suggestionText(exposure);
  return [
    BLANK_ROW,
    [`Shared code: ${file.filePath}`],
    ['Could be affected', couldBeAffectedText(projectName, exposure)],
    ['Really affected', reallyAffectedText(exposure)],
    ...(suggestion ? [['Suggestion', suggestion]] : []),
    BLANK_ROW,
    ['Project', 'Location', 'What'],
    ...exposure.importers.flatMap((importer) =>
      importer.references.flatMap((reference) =>
        referenceRows(importer.projectName, reference),
      ),
    ),
    ...exposure.sameProjectReferences.flatMap((reference) =>
      referenceRows(`${projectName} (same project)`, reference),
    ),
  ];
}

function render(report: Report): string {
  const rows: Row[] = [
    ['Moment audit'],
    ['Path', report.path],
    ['Packages', report.packageNames.join(', ')],
    ['Files with moment', filesWithMomentText(report)],
    ...(report.files.length === 0
      ? [BLANK_ROW, [`No moment usage found under ${report.path}`]]
      : [
          BLANK_ROW,
          ['Moment calls'],
          ['Location', 'Call'],
          ...report.files.flatMap(callRows),
          ...report.files.flatMap(sharedCodeRows),
        ]),
  ];

  return rows.map((row) => row.map(escapeCell).join(',')).join('\n');
}

export const csvOutput: OutputFormat = { render, fileExtension: 'csv' };
