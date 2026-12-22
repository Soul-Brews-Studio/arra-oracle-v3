// "Gone" completes a job. A note that is there, and not where the job was claimed for, must fail it, in words that name nothing.
import { expect, test } from 'bun:test';
import { removeNoteRows } from '@/indexer/remove-documents.ts';
import { newHost, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();
const NAMES = /c1|cedar|maple|words/;

test('the note moved to another space after the claim: the job fails and the next claim uses the new space', async () => {
  kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  kit.note('m1', 'maple');
  await workBatch(newHost(), () => kit.run("UPDATE oracle_documents SET tenant_id = 'maple' WHERE id = 'c1'"));
  expect(kit.row('jc')).toMatchObject({ status: 'error', error: 'the note is not in the space it was in when the job was claimed: no text is given and no vector is kept' });
  expect(kit.row('jc').error).not.toMatch(NAMES);
  expect(kit.stored.size).toBe(0);
  kit.run('UPDATE indexing_jobs SET finished_at = 1');
  await workBatch(newHost());
  expect(kit.stored.get('c1')?.metadata.tenant_id).toBe('maple');
});

test('a worker that reads with another host than it claimed with is told so; it does not read "gone"', async () => {
  kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  await newHost().indexing!.claim('m');
  const error = await newHost().indexing!.docText('c1').then(() => null, (e: Error) => e.message);
  expect(error).toBe('the note is in another space, and this host holds no claim on its job');
  expect(error).not.toMatch(NAMES);
});

test('the note went between the text and the vector: no vector of a note that is not there', async () => {
  kit.note('c1', 'cedar'); kit.job('jc', 'c1');
  await workBatch(newHost(), () => kit.env.dbMod.sqlite.transaction(() => { removeNoteRows(kit.env.dbMod.sqlite, ['c1']); kit.run("DELETE FROM oracle_documents WHERE id = 'c1'"); })());
  expect(kit.stored.size).toBe(0);
});
