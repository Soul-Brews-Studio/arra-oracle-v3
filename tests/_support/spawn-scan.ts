/** Calls that start bun without `env`: such a child gets the environment of the shell, not the cleaned one of the preload. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Glob } from 'bun';
import ts from 'typescript';

export function spawnsWithoutEnv(source: string, name = 'x.ts'): number[] {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true), lines: number[] = [];
  const property = (node: ts.ObjectLiteralExpression, key: string) => node.properties.find((p) => p.name?.getText() === key);
  const visit = (node: ts.Node) => {
    ts.forEachChild(node, visit);
    if (!ts.isCallExpression(node) || !/^Bun\.spawn(Sync)?$/.test(node.expression.getText())) return;
    const [first, second] = node.arguments;
    let command = first, options = second;
    if (first && ts.isObjectLiteralExpression(first)) {
      const cmd = property(first, 'cmd');
      command = cmd && ts.isPropertyAssignment(cmd) ? cmd.initializer : undefined; options = first;
    }
    const program = command && ts.isArrayLiteralExpression(command) ? command.elements[0]?.getText() : undefined;
    if (!program || !/^(process\.execPath|'bun'|"bun"|bun)$/.test(program)) return;
    const given = options && ts.isObjectLiteralExpression(options) && (property(options, 'env') || options.properties.some(ts.isSpreadAssignment));
    if (!given) lines.push(file.getLineAndCharacterOfPosition(node.getStart()).line + 1);
  };
  visit(file);
  return lines;
}

export function startsBunWithoutEnv(root: string): string[] {
  return ['tests', 'src'].flatMap((folder) => [...new Glob(`${folder}/**/*.{ts,tsx}`).scanSync({ cwd: root })].sort()
    .flatMap((path) => spawnsWithoutEnv(readFileSync(join(root, path), 'utf8'), path).map((line) => `${path}:${line}`)));
}
