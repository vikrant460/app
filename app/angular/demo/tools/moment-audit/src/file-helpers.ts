// tools/moment-audit/src/file-helpers.ts
// Small path helpers shared by the analysis files.

export const toPosixPath = (path: string): string => path.replace(/\\/g, '/');

export const isTestFile = (filePath: string): boolean => /\.(spec|test)\.ts$/.test(filePath);

// True when the file lives inside node_modules/<package> (this is how we know a declaration comes from that package)
export const isPathInsidePackage = (filePath: string, packageName: string): boolean =>
  toPosixPath(filePath).includes(`/node_modules/${packageName}/`);

export const findOwningPackage = (filePath: string, packageNames: string[]): string | undefined =>
  packageNames.find((packageName) => isPathInsidePackage(filePath, packageName));
