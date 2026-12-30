// #3353: the data dir name lives in src/const.ts and src/config/data-dir.ts only. Every other caller goes through
// resolveDataDir, so switching v2 -> v3 later is one decision in one place.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '../..');
const ALLOWED = new Set(['src/const.ts', 'src/config/data-dir.ts']);

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(full);
    return /\.(ts|tsx)$/.test(e.name) ? [full] : [];
  });
}

test("no code line in src/ or cli/src/ spells '.arra-oracle-v2' outside the resolver files", () => {
  const offenders: string[] = [];
  for (const file of [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'cli/src'))]) {
    const rel = path.relative(ROOT, file);
    if (ALLOWED.has(rel)) continue;
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      const t = line.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      if (t.includes('.arra-oracle-v2')) offenders.push(`${rel}:${i + 1}`);
    });
  }
  expect(offenders).toEqual([]);
});
