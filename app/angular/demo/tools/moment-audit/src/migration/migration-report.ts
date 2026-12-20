import type { FileMigrationPlan } from './migration-plan';

export type WriteOutcome = 'dry-run' | 'blocked-by-warnings' | 'written';

export function printFilePlan(
  displayPath: string,
  plan: FileMigrationPlan,
  outcome: WriteOutcome,
): void {
  console.log(`\n${displayPath}`);

  plan.replacements.forEach(({ line, before, replacement }) =>
    console.log(`  line ${line}: ${before}\n         -> ${replacement.text}`),
  );
  plan.warnings.forEach(({ line, message }) =>
    console.warn(`  WARNING line ${line}: ${message}`),
  );

  const summary = `${plan.replacements.length} replaceable, ${plan.warnings.length} to review`;
  const outcomeMessages: Record<WriteOutcome, string> = {
    'dry-run': `  (dry run, nothing written) ${summary}`,
    'blocked-by-warnings': `  not written: fix the warnings or use --partial. ${summary}`,
    written: `  written. ${summary}`,
  };
  console.log(outcomeMessages[outcome]);
}
