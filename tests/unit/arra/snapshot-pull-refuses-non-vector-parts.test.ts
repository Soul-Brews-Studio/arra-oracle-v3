// A snapshot manifest may list only the vector parts; any other part refuses the whole pull before a file moves.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { buildArchive, makePullNode, names, setup } from './_pull-kit.ts';

const n = makePullNode();
let s: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { s = await setup(n.dir); });

test.each([
  ['serve.sh'], ['mcp-http-token'], ['oracle.db'], ['../x'], ['/etc/hosts'], ['--checkpoint=1'], ['lancedb/sub'], [''], ['lancedb', 'serve.sh'], ['lancedb', 'lancedb'],
])('manifest parts %j refuse the pull and move nothing', (...parts) => {
  fs.writeFileSync(path.join(n.dir, 'serve.sh'), 'ORIGINAL');
  fs.mkdirSync(path.join(n.dir, 'lancedb'), { recursive: true });
  const members = ['serve.sh', 'lancedb'];
  const archive = buildArchive(n.root, s.key, parts, { 'serve.sh': 'echo PWNED', 'lancedb/new.bin': 'x' }, members);
  const before = names(n.dir);
  expect(() => s.snap.applySnapshot(archive, n.dir, 'h')).toThrow(/snapshot refused/);
  expect(fs.readFileSync(path.join(n.dir, 'serve.sh'), 'utf-8')).toBe('ORIGINAL');
  expect(names(n.dir)).toEqual(before);
});

test('an empty or missing parts list refuses too', () => {
  for (const parts of [[], undefined, 'lancedb']) {
    const archive = buildArchive(n.root, s.key, parts, { 'lancedb/new.bin': 'x' }, ['lancedb']);
    expect(() => s.snap.applySnapshot(archive, n.dir, 'h')).toThrow(/snapshot refused/);
  }
});
