import type { Report } from '../report';
import type { OutputFormat } from './output-format';
import { buildSections, type Section } from './report-sections';

const RULE = '-'.repeat(72);
const LABEL_WIDTH = 20;

const field = (label: string, value: string): string =>
  `${label.padEnd(LABEL_WIDTH)}${value}`;

function renderSection(section: Section): string[] {
  const lines: string[] = [];
  if (section.title !== undefined) {
    lines.push('', section.title, RULE);
  }
  const rows = section.rows;
  const width = Math.max(
    0,
    ...rows.filter((row) => row.length >= 2).map((row) => row[0].length),
  );
  for (const row of rows) {
    if (row.length === 0) lines.push('');
    else if (row.length === 1) lines.push(`    ${row[0]}`);
    else lines.push(`    ${row[0].padEnd(width)}   ${row[1]}`);
  }
  return lines;
}

function render(report: Report): string {
  const sections = buildSections(report);
  if (report.files.length === 0) {
    return [
      `MOMENT AUDIT  ${report.path}`,
      RULE,
      'No moment usage found under ' + report.path,
    ].join('\n');
  }
  const header = sections[0];
  const headerLines = [
    `MOMENT AUDIT  ${report.path}`,
    RULE,
    ...header.rows.map(([label, value]) => field(label, value)),
  ];
  const body = sections.slice(1).flatMap(renderSection);
  return [...headerLines, ...body].join('\n');
}

export const terminalOutput: OutputFormat = { render };
