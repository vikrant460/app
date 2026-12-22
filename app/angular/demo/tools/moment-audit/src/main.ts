import { audit } from './audit';
import { readOptions } from './options';
import { writeReport } from './output';

async function main(): Promise<void> {
  const { path, output } = readOptions(process.argv.slice(2));
  writeReport(await audit(path), output);
}

main().catch((error: Error) => {
  console.error(`\nmoment-audit stopped: ${error.message}`);
  process.exit(1);
});
