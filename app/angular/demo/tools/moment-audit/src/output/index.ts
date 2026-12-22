import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Report } from '../report';
import { csvOutput } from './csv-output';
import type { OutputFormat } from './output-format';
import { terminalOutput } from './terminal-output';

const OUTPUT_FORMATS: Record<string, OutputFormat> = {
  terminal: terminalOutput,
  csv: csvOutput,
};

export const OUTPUT_NAMES = Object.keys(OUTPUT_FORMATS);

export function writeReport(report: Report, outputName: string): void {
  const { render, fileExtension } = OUTPUT_FORMATS[outputName];
  const content = render(report);

  if (!fileExtension) {
    console.log(content);
    return;
  }
  const fileName = resolve(
    `moment-audit-${report.path.replace(/[^\w.-]+/g, '-')}.${fileExtension}`,
  );
  writeFileSync(fileName, content);
  console.log(`Report written to ${fileName}`);
}
