import type { Report } from '../report';

export interface OutputFormat {
  render: (report: Report) => string;
  fileExtension?: string;
}
