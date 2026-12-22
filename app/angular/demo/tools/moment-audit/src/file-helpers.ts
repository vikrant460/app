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

export const isInsidePath = (path: string, folder: string): boolean => {
  const normalizedPath = toPosixPath(path).toLowerCase();
  const normalizedFolder = toPosixPath(folder)
    .toLowerCase()
    .replace(/\/+$/, '');
  return (
    normalizedPath === normalizedFolder ||
    normalizedPath.startsWith(`${normalizedFolder}/`)
  );
};
