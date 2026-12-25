/** Two files or two folders change places: in one step where the system can do it, and in steps where it cannot. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { changePlaces } from '@/own/change-places.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

function two(kind: 'file' | 'folder'): [a: string, b: string, read: (at: string) => string] {
  const dir = tempDir('change-places-'), a = path.join(dir, 'in use'), b = path.join(dir, 'ก่อน');
  const inner = (at: string) => (kind === 'file' ? at : path.join(at, 'deep', 'inside'));
  for (const [at, text] of [[a, 'old'], [b, 'new']] as const) { fs.mkdirSync(path.dirname(inner(at)), { recursive: true }); fs.writeFileSync(inner(at), text); }
  return [a, b, (at) => fs.readFileSync(inner(at), 'utf8')];
}

describe('changePlaces', () => {
  for (const kind of ['file', 'folder'] as const) {
    test(`${kind}: this system does it in one step`, () => {
      const [a, b, read] = two(kind), rename = fs.renameSync;
      fs.renameSync = () => { throw new Error('done in steps'); };
      try { changePlaces(a, b); } finally { fs.renameSync = rename; }
      expect([read(a), read(b)]).toEqual(['new', 'old']);
      expect(fs.readdirSync(path.dirname(a))).toHaveLength(2);
    });

    test(`${kind}: in steps, on a system that cannot`, () => {
      const [a, b, read] = two(kind);
      changePlaces(a, b, () => false);
      expect([read(a), read(b)]).toEqual(['new', 'old']);
      expect(fs.readdirSync(path.dirname(a))).toHaveLength(2);
    });
  }

  for (const [where, names] of [['', true], [', also on a disk where it can have only one name', false]] as const) {
    test(`in steps, a file is there at every moment${where}`, () => {
      const [a, b, read] = two('file'), { renameSync: rename, linkSync: link } = fs, there: boolean[] = [];
      fs.renameSync = (from, to) => { there.push(fs.existsSync(a)); rename(from, to); there.push(fs.existsSync(a)); };
      if (!names) fs.linkSync = () => { throw Object.assign(new Error('ENOTSUP: operation not supported on socket, link'), { code: 'ENOTSUP' }); };
      try { changePlaces(a, b, () => false); } finally { Object.assign(fs, { renameSync: rename, linkSync: link }); }
      expect(there).toEqual([true, true, true, true]);
      expect([read(a), read(b)]).toEqual(['new', 'old']);
      expect(fs.readdirSync(path.dirname(a))).toHaveLength(2);
    });
  }
});
