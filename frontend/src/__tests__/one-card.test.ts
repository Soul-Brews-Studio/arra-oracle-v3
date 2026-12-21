// One card (grid review 2026-12-21: five paddings on one card shape). The card box is written once, as UI.card / UI.tile in
// shared-ui/src/ui-classes.ts; a page that types the box again by hand drifts. This fails on a hand-written copy.
import { expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (name === '__tests__' || name === 'node_modules') return [];
  return statSync(path).isDirectory() ? files(path) : name.endsWith('.tsx') ? [path] : [];
});
const COPIES = [/bg-bg-card border border-border rounded-xl p-4/, /rounded-xl border border-border bg-bg-card p-4/];

test('no page writes the card box by hand: use UI.card or UI.tile', () => {
  const found = files(ROOT).filter((file) => !file.endsWith('components/ui/Card.tsx')).filter((file) => COPIES.some((copy) => copy.test(readFileSync(file, 'utf8'))));
  expect(found.map((file) => file.slice(ROOT.length + 1))).toEqual([]);
});
