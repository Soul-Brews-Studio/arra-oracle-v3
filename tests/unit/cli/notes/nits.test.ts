// #3456: the smaller findings of the review.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { learned, previews, rawDelete, seedNote, world } from './_kit.ts';

test('clean keeps the preview of a note that is stored under section or chunk ids', async () => {
  const w = world((s) => { seedNote(s, 'long_0'); seedNote(s, 'deep__chunk_1'); seedNote(s, 'gone'); for (const id of ['long', 'deep', 'gone']) learned(s, id); rawDelete(s, 'gone'); });
  expect((await w.apply('clean')).code).toBe(0);
  expect(w.use(previews)).toEqual(['deep:true', 'gone:false', 'long:true']);
});

test('the audit line starts on a line of its own after a torn one', async () => {
  const w = world((s) => seedNote(s, 'a'));
  fs.mkdirSync(path.dirname(w.auditPath));
  fs.writeFileSync(w.auditPath, '{"event":"torn');
  await w.apply('clean');
  const lines = fs.readFileSync(w.auditPath, 'utf8').trim().split('\n');
  expect(JSON.parse(lines[1]!).command).toBe('clean');
});

test('a backup with another tier or type field of a note is refused', async () => {
  const w = world((s) => seedNote(s, 'a'));
  w.takeBackup();
  w.use((s) => { s.run("UPDATE node_field SET value_text = 'red' WHERE node_id = 'a'"); });
  expect((await w.run('remove', '--space', 'default', 'a', '--apply', '--confirm', 'default', '--backup', w.backup)).err).toContain('a note was changed since the backup');
});

test('a run that leaves rows says to keep the earlier backup', async () => {
  const w = world((s) => seedNote(s, 'a'));
  w.takeBackup();
  w.use((s) => { s.run("UPDATE oracle_documents SET updated_at = 2 WHERE id = 'a'"); });
  expect((await w.run('remove', '--space', 'default', 'a', '--apply', '--confirm', 'default', '--backup', w.backup)).err).toContain('keep any earlier backup');
});

test('clean says how many copies point at a note that is gone', async () => {
  const w = world((s) => { seedNote(s, 'a'); s.query("UPDATE oracle_documents SET superseded_by = 'gone', superseded_at = 1, superseded_reason = ? WHERE id = 'a'").run(DUP_REASON); });
  expect((await w.run('clean')).out).toContain('1 note(s) are marked as copies of a note that is gone');
});
