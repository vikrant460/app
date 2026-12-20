import type { SourceFile } from 'ts-morph';
import { findPackageChains } from '../analysis';
import { convertChain } from './migration-rules';
import type { Replacement, RuleContext } from './migration-rules';

export interface PlannedReplacement {
  start: number;
  end: number;
  line: number;
  before: string;
  replacement: Replacement;
}

export interface PlanWarning {
  line: number;
  message: string;
}

export interface FileMigrationPlan {
  filePath: string;
  replacements: PlannedReplacement[];
  warnings: PlanWarning[];
}

export function planFileMigration(
  sourceFile: SourceFile,
  packageNames: string[],
  context: RuleContext,
): FileMigrationPlan {
  const candidates: PlannedReplacement[] = [];
  const warnings: PlanWarning[] = [];

  findPackageChains(sourceFile, packageNames).forEach((chain) => {
    const line = chain.outermostCall.getStartLineNumber();
    const result = convertChain(chain, context);

    if ('warning' in result) {
      warnings.push({ line, message: result.warning });
      return;
    }
    candidates.push({
      start: chain.outermostCall.getStart(),
      end: chain.outermostCall.getEnd(),
      line,
      before: chain.outermostCall.getText(),
      replacement: result.replacement,
    });
  });

  const replacements: PlannedReplacement[] = [];
  let previousEnd = -1;
  [...candidates]
    .sort((a, b) => a.start - b.start)
    .forEach((candidate) => {
      if (candidate.start < previousEnd) {
        warnings.push({
          line: candidate.line,
          message:
            'nested inside another expression being migrated. Run the migration again after this one is written',
        });
        return;
      }
      replacements.push(candidate);
      previousEnd = candidate.end;
    });

  return {
    filePath: sourceFile.getFilePath(),
    replacements,
    warnings: warnings.sort((a, b) => a.line - b.line),
  };
}
