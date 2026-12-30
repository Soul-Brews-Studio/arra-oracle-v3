// dirInside: a directory built from a root and segments is the root or under it, as written and as the file system
// sees it. It creates nothing.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { OUTSIDE_ROOT, dirInside } from '@/util/dir-inside.ts';

const base = tempDir('arra-dir-inside-');
const root = path.join(base, 'root');
const other = path.join(base, 'other');
fs.mkdirSync(path.join(root, 'real'), { recursive: true });
fs.mkdirSync(other);
fs.symlinkSync(other, path.join(root, 'out'));
fs.symlinkSync(path.join(root, 'real'), path.join(root, 'in'));
fs.symlinkSync(path.join(base, 'missing'), path.join(root, 'dangling'));
fs.symlinkSync(root, path.join(base, 'root-link'));

test('a directory under the root is returned as written, and nothing is created', () => {
  expect(dirInside(root, 'a/b', 'c')).toBe(path.join(root, 'a', 'b', 'c'));
  expect(dirInside(root)).toBe(root);
  expect(dirInside(root, 'in', 'deeper')).toBe(path.join(root, 'in', 'deeper'));
  expect(dirInside(root, '..name', 'a..b', '.hidden')).toBe(path.join(root, '..name', 'a..b', '.hidden'));
  expect(fs.readdirSync(root).sort()).toEqual(['dangling', 'in', 'out', 'real']);
});

test.each([['..'], ['../other'], ['a/../../other'], ['real', '..', '..'], ['/etc'], ['a\u0000b']])('segments that leave the root (case %#) are outside', (...segments) => {
  expect(() => dirInside(root, ...segments)).toThrow(OUTSIDE_ROOT);
});

test('a sibling whose name starts with the root\'s name is outside', () => {
  fs.mkdirSync(path.join(base, 'root-2'));
  expect(() => dirInside(root, '../root-2')).toThrow(OUTSIDE_ROOT);
});

test('a link on the way that leads out, or nowhere, is outside', () => {
  expect(() => dirInside(root, 'out')).toThrow(OUTSIDE_ROOT);
  expect(() => dirInside(root, 'out', 'deeper', 'still')).toThrow(OUTSIDE_ROOT);
  expect(() => dirInside(root, 'dangling', 'x')).toThrow(OUTSIDE_ROOT);
  expect(fs.readdirSync(other)).toEqual([]);
  expect(fs.existsSync(path.join(base, 'missing'))).toBe(false);
});

test('a root that is itself a link works, and still confines', () => {
  const linked = path.join(base, 'root-link');
  expect(dirInside(linked, 'real', 'x')).toBe(path.join(linked, 'real', 'x'));
  expect(() => dirInside(linked, 'out', 'x')).toThrow(OUTSIDE_ROOT);
  expect(() => dirInside(linked, '..', 'other')).toThrow(OUTSIDE_ROOT);
});
