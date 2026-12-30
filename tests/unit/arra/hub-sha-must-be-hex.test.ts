// A hub's sha becomes part of a snapshot file name: anything but a hex commit id is refused, so a hub cannot
// steer a download (or a snapshot) outside the snapshots folder.
import { expect, test } from 'bun:test';
import { snapshotName } from '@/arra/snapshot.ts';

test('a path-shaped sha is refused', () => {
  expect(() => snapshotName({ model: 'bge-m3', sha: '/../../../xx' })).toThrow(/commit id/);
  expect(() => snapshotName({ model: 'bge-m3', sha: 'abc/def' })).toThrow(/commit id/);
});

test('a real commit id still names the snapshot', () => {
  expect(snapshotName({ model: 'bge-m3', sha: '0123456789abcdef0123' })).toBe('lancedb-bge-m3-0123456789ab.tar.zst');
});
