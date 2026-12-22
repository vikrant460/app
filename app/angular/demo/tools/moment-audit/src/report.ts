export interface Usage {
  filePath: string;
  line: number;
  pattern: string;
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
}

export interface Report {
  path: string;
  packageNames: string[];
  files: MomentFileReport[];
}
