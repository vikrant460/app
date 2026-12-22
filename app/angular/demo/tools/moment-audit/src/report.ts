export interface UsageSummary {
  method: string; // 'moment' | 'format' | 'add' | 'tz' | ...
  count: number; // total call sites in scope
  files: number; // distinct files in scope
  examplePattern: string;
}
export interface Usage {
  filePath: string;
  line: number;
  pattern: string;
  method: string;
}

export interface Reference {
  filePath: string;
  line: number;
  importedNames: string[];
  momentCalls: Usage[];
}

export interface Importer {
  projectName: string;
  projectType: string | undefined;
  dependentCount: number;
  references: Reference[];
}

export interface Exposure {
  dependentCount: number;
  importers: Importer[];
  sameProjectReferences: Reference[];
}

export interface MomentFileReport {
  filePath: string;
  projectName: string;
  importsMoment: boolean;
  usages: Usage[];
  exposure: Exposure | undefined;
  usageSummary: UsageSummary[];
  constructions: UsageSummary[];
}

export interface Report {
  path: string;
  packageNames: string[];
  files: MomentFileReport[];
  usageSummary: UsageSummary[];
  constructions: UsageSummary[];
}
