import { workspaceRoot } from '@nx/devkit';
import { Node, SyntaxKind, ts } from 'ts-morph';
import type { CallExpression, SourceFile } from 'ts-morph';
import { relative } from 'node:path';
import { findOwningPackage, toPosixPath } from './file-helpers';
import type { Usage } from './report';

function describeCall(declaration: Node, packageName: string): string {
  const name = declaration.getSymbol()?.getName();

  if (
    name === undefined ||
    name === ts.InternalSymbolName.Call ||
    name === packageName
  ) {
    return `${packageName}()`;
  }
  const isMethod =
    Node.isMethodSignature(declaration) ||
    Node.isMethodDeclaration(declaration);
  return isMethod ? `.${name}()` : `${packageName}.${name}()`;
}

function unwrap(node: Node): Node {
  return Node.isParenthesizedExpression(node) ||
    Node.isNonNullExpression(node) ||
    Node.isAsExpression(node)
    ? unwrap(node.getExpression())
    : node;
}

function findReceiverCall(call: CallExpression): CallExpression | undefined {
  const callee = call.getExpression();
  if (!Node.isPropertyAccessExpression(callee)) return undefined;

  const receiver = unwrap(callee.getExpression());
  return Node.isCallExpression(receiver) ? receiver : undefined;
}

function describeChain(
  call: CallExpression,
  descriptions: Map<CallExpression, string>,
): string {
  const receiver = findReceiverCall(call);
  const before =
    receiver && descriptions.has(receiver)
      ? describeChain(receiver, descriptions)
      : '';
  return before + descriptions.get(call);
}

export function findUsages(
  sourceFile: SourceFile,
  packageNames: string[],
): Usage[] {
  const typeChecker = sourceFile.getProject().getTypeChecker();
  const filePath = toPosixPath(
    relative(workspaceRoot, sourceFile.getFilePath()),
  );
  const descriptions = new Map<CallExpression, string>();

  sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression).forEach((call) => {
    const declaration = typeChecker
      .getResolvedSignature(call)
      ?.getDeclaration();
    const packageName =
      declaration &&
      findOwningPackage(
        declaration.getSourceFile().getFilePath(),
        packageNames,
      );

    if (declaration && packageName) {
      descriptions.set(call, describeCall(declaration, packageName));
    }
  });

  const calls = [...descriptions.keys()];
  const callsWithLongerChain = new Set(calls.map(findReceiverCall));

  return calls
    .filter((call) => !callsWithLongerChain.has(call))
    .map((call) => ({
      filePath,
      line: call.getStartLineNumber(),
      pattern: describeChain(call, descriptions),
    }))
    .sort((a, b) => a.line - b.line);
}

export function importsPackage(
  sourceFile: SourceFile,
  packageNames: string[],
): boolean {
  return [
    ...sourceFile.getImportDeclarations(),
    ...sourceFile.getExportDeclarations(),
  ].some((declaration) => {
    const resolvedFile = declaration.getModuleSpecifierSourceFile();
    return (
      resolvedFile !== undefined &&
      findOwningPackage(resolvedFile.getFilePath(), packageNames) !== undefined
    );
  });
}
