// `private-store restore` (#3436): only a finished, unchanged backup of this space, only where there is no store, and then the
// store is brought in line with the notes as they are now.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, dropNote, names, seedNotes } from '@tests/_support/private-cli-kit.ts';
import { folderOf, local, root, stored, todo } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const IDS = names('relic', 5);
seedNotes('relic', IDS);
const dir = tempDir('private-restore-'), good = path.join(dir, 'good');
expect((await cli(apply('fill', 'relic'))).code).toBe(0);
expect((await cli(apply('backup', 'relic', '--to', good))).code).toBe(0);
afterAll(async () => { await closeLanceStores(); await local.stop(); });
const restore = (from: string, space = 'relic') => cli(apply('restore', space, '--from', from));

test('never over a store that is there', async () => {
  const { code, out } = await restore(good);
  expect([code, out.includes('never writes over one')]).toEqual([1, true]);
  expect((await stored('relic')).length).toBe(5);
});

test('a changed, unfinished or other space\'s backup is refused', async () => {
  fs.renameSync(folderOf('relic'), path.join(dir, 'aside'));
  const copy = (name: string) => { fs.cpSync(good, path.join(dir, name), { recursive: true }); return path.join(dir, name); };
  const added = copy('added');
  fs.writeFileSync(path.join(added, 'extra'), 'x');
  const changed = copy('changed');
  fs.appendFileSync(path.join(changed, 'private_docs.model.json'), ' ');
  const unfinished = copy('unfinished');
  fs.unlinkSync(path.join(unfinished, 'backup.json'));
  for (const from of [added, changed, unfinished]) expect((await restore(from)).code).toBe(1);
  expect((await restore(good, 'cedar')).out).toContain('of another space');
  expect([fs.existsSync(folderOf('relic')), fs.existsSync(folderOf('cedar'))]).toEqual([false, false]);
});

test('a dry run writes nothing', async () => {
  const { code } = await cli(['restore', '--space', 'relic', '--from', good]);
  expect([code, fs.existsSync(folderOf('relic')), todo()]).toEqual([0, false, []]);
});

test('restores, then follows the notes: a removed one goes, a new one comes', async () => {
  dropNote(IDS[0]!);
  seedNotes('relic', ['relic-secretid-new']);
  const { code, out } = await restore(good);
  expect(out).toContain('restored');
  expect(code).toBe(0);
  expect((await stored('relic')).map((row) => row.id)).toEqual([...IDS.slice(1), 'relic-secretid-new'].sort());
  expect(todo()).toEqual([]);
  expect(out).not.toMatch(/secretwording|secretid|private-restore-/);
});

test('a space that is switched off is refused before anything is staged', async () => {
  seedNotes('cedar', ['cedar-secretid-1']);
  const copy = path.join(dir, 'cedar');
  expect((await cli(apply('fill', 'cedar'))).code).toBe(0);
  expect((await cli(apply('backup', 'cedar', '--to', copy))).code).toBe(0);
  fs.renameSync(folderOf('cedar'), path.join(dir, 'cedar-aside'));
  const listed = process.env.ORACLE_PRIVATE_VECTOR_SPACES;
  process.env.ORACLE_PRIVATE_VECTOR_SPACES = 'relic';
  try {
    for (const argv of [['restore', '--space', 'cedar', '--from', copy], apply('restore', 'cedar', '--from', copy)]) {
      const { code, out } = await cli(argv);
      expect([code, out.includes('not switched on')]).toEqual([1, true]);
    }
  } finally { process.env.ORACLE_PRIVATE_VECTOR_SPACES = listed; }
  const staging = path.join(root, 'private-restore');
  expect([fs.existsSync(folderOf('cedar')), fs.existsSync(staging) ? fs.readdirSync(staging) : []]).toEqual([false, []]);
});
