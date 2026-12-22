// Archive members are vetted before extraction: links, '..', extra files and tar options never reach the data dir.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { buildArchive, makePullNode, names, setup } from './_pull-kit.ts';

const n = makePullNode();
let s: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { s = await setup(n.dir); });
const pull = (archive: string) => s.snap.applySnapshot(archive, n.dir, 'h');
const untouched = () => {
  fs.mkdirSync(path.join(n.dir, 'lancedb'), { recursive: true });
  fs.writeFileSync(path.join(n.dir, 'lancedb', 'keep.bin'), 'KEEP');
  return names(n.dir);
};

test('a symlink member inside a part refuses the pull', () => {
  const before = untouched();
  const archive = buildArchive(n.root, s.key, ['lancedb'], { 'lancedb/a.bin': 'a' }, ['lancedb'], (st) => fs.symlinkSync(path.join(n.dir, 'serve.sh'), path.join(st, 'lancedb', 'link')));
  expect(() => pull(archive)).toThrow(/link or special/);
  expect(names(n.dir)).toEqual(before);
  expect(fs.readFileSync(path.join(n.dir, 'lancedb', 'keep.bin'), 'utf-8')).toBe('KEEP');
});

test('a hard-link member refuses the pull', () => {
  const before = untouched();
  const archive = buildArchive(n.root, s.key, ['lancedb'], { 'lancedb/a.bin': 'a' }, ['lancedb'], (st) => fs.linkSync(path.join(st, 'lancedb', 'a.bin'), path.join(st, 'lancedb', 'b.bin')));
  expect(() => pull(archive)).toThrow(/snapshot refused/);
  expect(names(n.dir)).toEqual(before);
});

test('a file outside the vector parts refuses the pull even when the manifest is clean', () => {
  const before = untouched();
  const archive = buildArchive(n.root, s.key, ['lancedb'], { 'lancedb/a.bin': 'a', 'serve.sh': 'echo PWNED' }, ['lancedb', 'serve.sh']);
  expect(() => pull(archive)).toThrow(/not a vector part/);
  expect(names(n.dir)).toEqual(before);
});

test('a ".." member refuses the pull', () => {
  const before = untouched();
  const archive = buildArchive(n.root, s.key, ['lancedb'], { 'lancedb/a.bin': 'a' }, ['lancedb', 'lancedb/../lancedb/a.bin']);
  expect(() => pull(archive)).toThrow(/snapshot refused/);
  expect(names(n.dir)).toEqual(before);
});

test('a clean archive still restores the part and moves the old one aside', () => {
  untouched();
  const archive = buildArchive(n.root, s.key, ['lancedb'], { 'lancedb/oracle.lance/data.bin': 'v2' }, ['lancedb']);
  const r = pull(archive);
  expect(r.matched).toBe(true);
  expect(r.restored).toEqual(['lancedb']);
  expect(fs.readFileSync(path.join(n.dir, 'lancedb', 'oracle.lance', 'data.bin'), 'utf-8')).toBe('v2');
  expect(fs.readFileSync(path.join(n.dir, r.movedAside![0]!, 'keep.bin'), 'utf-8')).toBe('KEEP');
  expect(names(n.dir).filter((f) => f.startsWith('.pull-'))).toEqual([]);
});
