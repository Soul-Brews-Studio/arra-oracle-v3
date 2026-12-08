/**
 * Rewrite deep relative imports to the tsconfig path aliases (CLAUDE.md "Path aliases"):
 *   @/*      -> src/*
 *   @tools/* -> tools/*
 *   @tests/* -> tests/*
 *
 * A specifier is rewritten when it points into one of those trees AND either crosses into another top-level
 * folder (tests/ -> src/, scripts/ -> src/) or climbs two or more levels (`../../`). `./x` and a single `../x`
 * inside the same tree stay as they are. Only module specifiers change: `from '...'`, `import '...'`,
 * `import('...')`, `require('...')` and `mock.module('...')`. `new URL('...', import.meta.url)` is left alone.
 *
 * Skipped, because they resolve with their own tsconfig or are hashed/bundled by another tool:
 * cli/, workers/, frontend/, packages/, tools/maw-plugin-arra/, and tools/maw-plugin/ outside __tests__/.
 *
 *   bun scripts/codemod-aliases.ts            # dry run: counts per folder
 *   bun scripts/codemod-aliases.ts --write    # rewrite the files
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';

export const ROOT = resolve(import.meta.dir, '..');
const ALIAS: Record<string, string> = { src: '@/', tools: '@tools/', tests: '@tests/' };
const SCAN = ['src', 'tests', 'tools', 'scripts', 'benchmarks', 'bin', 'api'];
const SKIP = [/^tools\/maw-plugin-arra\//, /^tools\/maw-plugin\/(?!__tests__\/)/, /\/fixtures\//, /^scripts\/codemod-aliases\.ts$/, /^tests\/build\/import-aliases\.test\.ts$/];
const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;
const SPEC = /(\bfrom\s*|\bimport\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bmock\.module\s*\(\s*)(['"])(\.{1,2}\/[^'"\n]*)\2/g;

export function aliasFor(importer: string, spec: string): string | null {
  const target = relative(ROOT, resolve(ROOT, dirname(importer), spec)).split(sep).join('/');
  if (target.startsWith('..')) return null;
  const [top, ...rest] = target.split('/');
  const alias = ALIAS[top];
  if (!alias || rest.length === 0) return null;
  const crosses = importer.split('/')[0] !== top;
  if (!crosses && !spec.startsWith('../../')) return null;
  const trailing = spec.endsWith('/') ? '/' : '';
  return alias + rest.join('/') + trailing;
}

export function rewrite(importer: string, text: string): { text: string; count: number } {
  let count = 0;
  const out = text.replace(SPEC, (whole, lead: string, quote: string, spec: string) => {
    const next = aliasFor(importer, spec);
    if (!next) return whole;
    count++;
    return `${lead}${quote}${next}${quote}`;
  });
  return { text: out, count };
}

export function trackedFiles(): string[] {
  const proc = Bun.spawnSync(['git', 'ls-files', ...SCAN], { cwd: ROOT });
  return proc.stdout.toString().split('\n').filter((f) => CODE.test(f) && !SKIP.some((re) => re.test(f)));
}

if (import.meta.main) {
  const write = process.argv.includes('--write');
  const perTop = new Map<string, number>();
  let files = 0;
  let total = 0;
  for (const file of trackedFiles()) {
    const before = readFileSync(resolve(ROOT, file), 'utf8');
    const { text, count } = rewrite(file, before);
    if (!count) continue;
    files++;
    total += count;
    const top = file.split('/').slice(0, 2).join('/');
    perTop.set(top, (perTop.get(top) ?? 0) + count);
    if (write) writeFileSync(resolve(ROOT, file), text);
  }
  for (const [top, n] of [...perTop].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(6)}  ${top}`);
  console.log(`${write ? 'rewrote' : 'would rewrite'} ${total} specifiers in ${files} files`);
}
