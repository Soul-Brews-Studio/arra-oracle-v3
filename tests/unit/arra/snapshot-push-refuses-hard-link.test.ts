// A snapshot push sends only a real snapshot: a hard link in the snapshots folder may be any file of the data dir.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { snapshotFileOrThrow } from '@/arra/snapshot-confine.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-snap-hl-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const snaps = path.join(dir, 'snapshots');
fs.mkdirSync(snaps, { recursive: true });
fs.writeFileSync(path.join(dir, 'state-file'), 'STATE');
fs.linkSync(path.join(dir, 'state-file'), path.join(snaps, 'h.tar.zst'));
fs.writeFileSync(path.join(snaps, 'real.tar.zst'), 'zst');

test('a hard-linked .tar.zst is refused', () => {
  expect(() => snapshotFileOrThrow('h.tar.zst', dir)).toThrow(/hard-linked/);
});

test('a plain snapshot still passes', () => {
  expect(snapshotFileOrThrow('real.tar.zst', dir)).toBe('real.tar.zst');
});
