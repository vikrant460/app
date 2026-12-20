export const toPosixPath = (path: string): string => path.replace(/\\/g, '/');

export const isTestFile = (filePath: string): boolean =>
  /\.(spec|test)\.ts$/.test(filePath);

export const isPathInsidePackage = (
  filePath: string,
  packageName: string,
): boolean => toPosixPath(filePath).includes(`/node_modules/${packageName}/`);

export const findOwningPackage = (
  filePath: string,
  packageNames: string[],
): string | undefined =>
  packageNames.find((packageName) =>
    isPathInsidePackage(filePath, packageName),
  );
