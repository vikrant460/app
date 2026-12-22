import type {
  Importer,
  MomentFileReport,
  Reference,
  Report,
  Usage,
  UsageSummary,
} from '../report';
import {
  TYPES_ONLY_TEXT,
  constructionsLine,
  couldBeAffectedText,
  filesWithMomentText,
  importText,
  locationOf,
  momentCallInUserText,
  momentCallText,
  plural,
  reallyAffectedText,
  suggestionText,
  usageSummaryLine,
  usageSummaryTitle,
} from './wording';

export type Row = string[];

export interface Section {
  title?: string;
  rows: Row[];
}

function groupUsages(usages: Usage[]): { usage: Usage; count: number }[] {
  const groups = new Map<string, { usage: Usage; count: number }>();
  for (const usage of usages) {
    const key = `${usage.line}:${usage.pattern}:${usage.method ?? ''}`;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
    } else {
      groups.set(key, { usage, count: 1 });
    }
  }
  return [...groups.values()];
}

function callRows(file: MomentFileReport): Row[] {
  if (file.usages.length === 0) {
    return [[file.filePath, TYPES_ONLY_TEXT]];
  }
  return groupUsages(file.usages).map(({ usage, count }) => {
    const text = momentCallText(file, usage);
    return [
      locationOf(usage.filePath, usage.line),
      count > 1 ? `${text} (called ${count} times)` : text,
    ];
  });
}

function referenceRows(reference: Reference): Row[] {
  return [
    [locationOf(reference.filePath, reference.line), importText(reference)],
    ...reference.momentCalls.map((call) => [
      locationOf(call.filePath, call.line),
      momentCallInUserText(call),
    ]),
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
  return `${projectName} (${projectType ?? 'project'}${usedBy})`;
}

function sharedCodeRows(file: MomentFileReport): Row[] {
  const { exposure, projectName } = file;
  if (!exposure) return [];

  const suggestion = suggestionText(exposure);
  const importerRows = exposure.importers.flatMap((importer) => [
    [describeImporter(importer)],
    ...importer.references.flatMap(referenceRows),
  ]);
  const sameProjectRows =
    exposure.sameProjectReferences.length > 0
      ? [
          [`Inside ${projectName} (must move or change too)`],
          ...exposure.sameProjectReferences.flatMap(referenceRows),
        ]
      : [];

  const referenceLines = [...importerRows, ...sameProjectRows];

  return [
    ['Could be affected', couldBeAffectedText(projectName, exposure)],
    ['Really affected', reallyAffectedText(exposure)],
    ...(suggestion ? [['Suggestion', suggestion]] : []),
    ...(referenceLines.length > 0
      ? [['Project', 'Location', 'What'], ...referenceLines]
      : []),
  ];
}
function usageSummaryRows(summaries: UsageSummary[]): Row[] {
  return summaries.map((summary) => [
    usageSummaryTitle(summary),
    usageSummaryLine(summary),
  ]);
}

export function buildSections(report: Report): Section[] {
  const { files } = report;
  const sharedCount = files.filter(
    ({ exposure }) => exposure && exposure.importers.length > 0,
  ).length;
  const hasExposure = files.some(({ exposure }) => exposure);

  const sections: Section[] = [
    {
      rows: [
        ['Path', report.path],
        ['Packages', report.packageNames.join(', ')],
        ['Files with moment', filesWithMomentText(report)],
        ...(hasExposure
          ? [
              [
                'Shared with others',
                sharedCount === 0
                  ? 'not imported by other projects'
                  : `${plural(sharedCount, 'file')} imported by other projects`,
              ],
            ]
          : []),
      ],
    },
  ];

  const usageSummary = report.usageSummary ?? [];
  if (usageSummary.length > 0) {
    sections.push({
      title: 'Top moment methods (most used first)',
      rows: [['Method', 'Usage'], ...usageSummaryRows(usageSummary)],
    });
  }

  if (files.length === 0) {
    sections.push({
      rows: [[`No moment usage found under ${report.path}`]],
    });
    return sections;
  }

  sections.push({
    title: 'MOMENT CALLS',
    rows: [['Location', 'Call'], ...files.flatMap(callRows)],
  });

  for (const file of files) {
    const fileSummary = file.usageSummary ?? [];
    if (fileSummary.length === 0) continue;
    if (sameSummary(fileSummary, usageSummary)) continue;
    sections.push({
      title: `Most used moment methods in ${file.filePath} (${plural(file.usages.length, 'step')})`,
      rows: [['Method', 'Usage'], ...usageSummaryRows(fileSummary)],
    });
  }

  for (const file of files) {
    const rows = sharedCodeRows(file);
    if (rows.length > 0) {
      sections.push({ title: `SHARED CODE  ${file.filePath}`, rows });
    }
  }

  return sections;
}

function sameSummary(a: UsageSummary[], b: UsageSummary[]): boolean {
  const key = (list: UsageSummary[]) =>
    list.map((s) => `${s.method}:${s.count}:${s.files}`).join('|');
  return key(a) === key(b);
}
