import { OUTPUT_NAMES } from './output';

interface Options {
  path: string;
  output: string;
}

const SUPPORTED_OPTIONS = ['path', 'output'];

function readOption(args: string[], name: string): string | undefined {
  const prefix = `--${name}=`;
  return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

const isSupported = (arg: string): boolean =>
  SUPPORTED_OPTIONS.some(
    (name) => arg === `--${name}` || arg.startsWith(`--${name}=`),
  );

export function readOptions(args: string[]): Options {
  const unknownOptions = args.filter((arg) => !isSupported(arg));
  if (unknownOptions.length > 0) {
    throw new Error(
      `Unknown option: ${unknownOptions.join(', ')}. Supported: --path=<lib folder or file> --output=${OUTPUT_NAMES.join('|')}`,
    );
  }

  const path = readOption(args, 'path');
  if (!path) {
    throw new Error(
      'Enter a path to analyze, for example --path=libs/shared-a (a lib folder or a single file)',
    );
  }

  const output = readOption(args, 'output') ?? 'terminal';
  if (!OUTPUT_NAMES.includes(output)) {
    throw new Error(
      `Unknown output "${output}". Use one of: ${OUTPUT_NAMES.join(', ')}`,
    );
  }

  return { path, output };
}
