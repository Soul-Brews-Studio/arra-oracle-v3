/** The folder `.arra/before`: each index that is put aside has a name of its own, and only a whole one can be gone back to. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { newOldName, oldDir, oldIndexes } from '@/own/old-indexes.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

function put(place: string): string {
  fs.mkdirSync(place, { recursive: true });
  fs.writeFileSync(path.join(place, 'oracle.db'), '');
  return place;
}

test('several in one second: each has its own name, whatever stands behind it', () => {
  const dir = tempDir('old-names-'), names = (['-damaged', '', '-unfinished', ''] as const).map((end) => put(newOldName(dir, end)));
  expect(new Set(names.map((name) => name.replace(/-[a-z]+$/, '')))).toHaveProperty('size', 4);
  expect(oldIndexes(dir).map((one) => one.whole).sort()).toEqual([false, false, true, true]);
});

test('several in one second: the later one comes later, also when an earlier name is free again', () => {
  const dir = tempDir('old-free-again-'), [first, second] = [put(newOldName(dir)), put(newOldName(dir))];
  fs.renameSync(first, path.join(dir, 'in use again'));
  const third = put(newOldName(dir));
  expect(oldIndexes(dir).map((one) => one.at)).toEqual([second, third]);
});

test('the oldest comes first, and what somebody else put there is no index of before', () => {
  const dir = tempDir('old-order-'), names = ['2026-12-24-09.10.11', '2026-12-24-09.10.11-2', '2026-12-25-01.02.03'];
  for (const name of [...names].reverse()) put(path.join(oldDir(dir), name));
  put(path.join(oldDir(dir), 'my copy'));
  fs.mkdirSync(path.join(oldDir(dir), '2026-12-25-04.05.06')); // nothing in it
  expect(oldIndexes(dir).map((one) => path.basename(one.at))).toEqual(names);
  expect(oldIndexes(dir)[2]!.since).toEqual(new Date(2026, 11, 25, 1, 2, 3));
});
