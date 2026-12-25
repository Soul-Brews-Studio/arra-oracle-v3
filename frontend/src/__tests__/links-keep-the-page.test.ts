// A plain link to one of Studio's own pages loads all of Studio again, and a page that is loaded begins where the last tab went, not where this one stands.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('inside Studio a link goes through the router (AppLink)', () => {
  const root = join(import.meta.dir, '../..');
  const files = ['src', 'shared-ui/src'].flatMap((dir) => [...new Bun.Glob(`${dir}/**/*.tsx`).scanSync(root)]).filter((file) => !file.includes('__tests__'));
  const plain = files.flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/<a\s[^>]*?href=["'{`]+\/(?!\/)[^"'`]*/g)].map(([found]) => `${file}: ${found}`));
  expect(files.length).toBeGreaterThan(100);
  expect(plain).toEqual([]);
});
