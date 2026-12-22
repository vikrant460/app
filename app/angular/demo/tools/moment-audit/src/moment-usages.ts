import { workspaceRoot } from '@nx/devkit';
import { Node, SyntaxKind, ts } from 'ts-morph';
import type { CallExpression, SourceFile } from 'ts-morph';
import { relative } from 'node:path';
import { findOwningPackage, toPosixPath } from './file-helpers';
import type { Usage, UsageSummary } from './report';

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
  const callsWithLongerChain = new Set<CallExpression>();
  for (const call of calls) {
    let receiver = findReceiverCall(call);
    while (receiver) {
      callsWithLongerChain.add(receiver);
      receiver = findReceiverCall(receiver);
    }
  }

  return calls
    .filter((call) => !callsWithLongerChain.has(call))
    .flatMap((call) => {
      const pattern = describeChain(call, descriptions);
      const line = call.getStartLineNumber();
      const methods = getChainMethods(call, descriptions);

      if (methods.length === 0) {
        const hasArgs = call.getArguments().length > 0;
        return [
          {
            filePath,
            line,
            pattern,
            method: hasArgs ? 'moment(value)' : 'moment()',
          },
        ];
      }
      return methods.map((method) => ({ filePath, line, pattern, method }));
    })
    .sort(
      (a, b) =>
        a.line - b.line || (a.method ?? '').localeCompare(b.method ?? ''),
    );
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
function getChainMethods(
  call: CallExpression,
  descriptions: Map<CallExpression, string>,
): string[] {
  const methods: string[] = [];
  let current: CallExpression | undefined = call;
  while (current) {
    const pattern = descriptions.get(current);
    if (pattern) {
      const matches = [...pattern.matchAll(/\.([A-Za-z_$][\w$]*)\(/g)].map(
        (m) => m[1],
      );
      methods.unshift(...matches);
    }
    current = findReceiverCall(current);
  }
  return methods;
}

function summarize(usages: Usage[]): UsageSummary[] {
  const byMethod = new Map<string, UsageSummary & { fileSet: Set<string> }>();
  for (const u of usages) {
    const method = u.method ?? 'moment';
    let entry = byMethod.get(method);
    if (!entry) {
      entry = {
        method,
        count: 0,
        files: 0,
        examplePattern: u.pattern,
        fileSet: new Set(),
      };
      byMethod.set(method, entry);
    }
    entry.count += 1;
    entry.fileSet.add(u.filePath);
  }
  return [...byMethod.values()]
    .map(({ fileSet, ...rest }) => ({ ...rest, files: fileSet.size }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.files - a.files ||
        a.method.localeCompare(b.method),
    );
}

const isMomentConstructor = (u: Usage): boolean =>
  (u.method ?? 'moment').startsWith('moment');

export function summarizeUsages(usages: Usage[]): UsageSummary[] {
  return summarize(usages.filter((u) => !isMomentConstructor(u)));
}

export function summarizeConstructions(usages: Usage[]): UsageSummary[] {
  return summarize(usages.filter(isMomentConstructor));
}
