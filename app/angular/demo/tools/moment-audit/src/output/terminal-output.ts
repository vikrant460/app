import type { Importer, MomentFileReport, Reference, Report } from '../report';
import type { OutputFormat } from './output-format';
import {
  TYPES_ONLY_TEXT,
  couldBeAffectedText,
  filesWithMomentText,
  importText,
  locationOf,
  momentCallInUserText,
  momentCallText,
  plural,
  reallyAffectedText,
  suggestionText,
} from './wording';

interface Row {
  location: string;
  text: string;
}

type Line = string | Row;

const RULE = '-'.repeat(72);
const LABEL_WIDTH = 20;

const field = (label: string, value: string): string =>
  `${label.padEnd(LABEL_WIDTH)}${value}`;

const section = (title: string): string[] => ['', title, RULE];

function renderLines(lines: Line[]): string[] {
  const rows = lines.filter((line): line is Row => typeof line !== 'string');
  const width = Math.max(0, ...rows.map(({ location }) => location.length));
  return lines.map((line) =>
    typeof line === 'string'
      ? line
      : `    ${line.location.padEnd(width)}   ${line.text}`,
  );
}

function summaryLines(report: Report): string[] {
  const { path, packageNames, files } = report;
  const sharedCount = files.filter(
    ({ exposure }) => exposure && exposure.importers.length > 0,
  ).length;
  const hasExposure = files.some(({ exposure }) => exposure);

  return [
    `MOMENT AUDIT  ${path}`,
    RULE,
    field('Packages', packageNames.join(', ')),
    field('Files with moment', filesWithMomentText(report)),
    ...(hasExposure
      ? [
          field(
            'Shared with others',
            `${plural(sharedCount, 'file')} imported by other projects`,
          ),
        ]
      : []),
  ];
}

function callRows(file: MomentFileReport): Row[] {
  if (file.usages.length === 0) {
    return [{ location: file.filePath, text: TYPES_ONLY_TEXT }];
  }
  return file.usages.map((usage) => ({
    location: locationOf(usage.filePath, usage.line),
    text: momentCallText(file, usage),
  }));
}

function callLines({ files }: Report): string[] {
  return renderLines(
    files.flatMap((file, index) => [
      ...(index > 0 ? [''] : []),
      ...callRows(file),
    ]),
  );
}

function referenceRows(reference: Reference): Row[] {
  return [
    {
      location: locationOf(reference.filePath, reference.line),
      text: importText(reference),
    },
    ...reference.momentCalls.map((call) => ({
      location: locationOf(call.filePath, call.line),
      text: momentCallInUserText(call),
    })),
  ];
}

function describeImporter({
  projectName,
  projectType,
  dependentCount,
}: Importer): string {
  const usedBy =
    dependentCount > 0
      ? `, used by ${plural(dependentCount, 'other project')}`
      : '';
  return `  ${projectName} (${projectType ?? 'project'}${usedBy})`;
}

function sharedCodeLines(file: MomentFileReport): string[] {
  const { exposure, projectName } = file;
  if (!exposure) return [];

  const suggestion = suggestionText(exposure);
  const usageLines: Line[] = [
    ...exposure.importers.flatMap((importer) => [
      describeImporter(importer),
      ...importer.references.flatMap(referenceRows),
    ]),
    ...(exposure.sameProjectReferences.length > 0
      ? [
          `  Inside ${projectName} (must move or change too)`,
          ...exposure.sameProjectReferences.flatMap(referenceRows),
        ]
      : []),
  ];

  return [
    ...section(`SHARED CODE  ${file.filePath}`),
    field('Could be affected', couldBeAffectedText(projectName, exposure)),
    field('Really affected', reallyAffectedText(exposure)),
    ...(suggestion ? [field('Suggestion', suggestion)] : []),
    '',
    ...renderLines(usageLines),
  ];
}

function render(report: Report): string {
  if (report.files.length === 0) {
    return `No moment usage found under ${report.path}`;
  }
  return [
    ...summaryLines(report),
    ...section('MOMENT CALLS'),
    ...callLines(report),
    ...report.files.flatMap(sharedCodeLines),
  ].join('\n');
}

export const terminalOutput: OutputFormat = { render };
