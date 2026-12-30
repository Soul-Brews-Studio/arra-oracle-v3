/** A job whose note has no row: while any space is private nobody can say whose the id was, so it ends as gone; with none it is handed out as before. */
import { expect, test } from 'bun:test';
import { claimJobs, GONE_NOTE_JOB, MAX_ATTEMPTS } from '@/indexer/jobs-claim.ts';
import { usePrivateKit } from './_private-kit.ts';

const kit = usePrivateKit('claim-rowless');

test.each([['relic', ['pub1']], [undefined, ['no-row', 'pub1']]])('private spaces: %s', (setting, handedOut) => {
  if (setting === undefined) delete process.env.ORACLE_PRIVATE_SPACES;
  const ins = kit.sqlite.prepare("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES (?, ?, 'a', 'ca', 'pending', 0, ?)");
  ins.run('j1', 'no-row', 1); ins.run('j2', 'pub1', 2);
  expect(claimJobs(kit.sqlite, 'a', 5).map((job) => job.docId)).toEqual(handedOut);
  const row = kit.sqlite.query("SELECT status, attempts, error FROM indexing_jobs WHERE id = 'j1'").get();
  expect(row).toEqual(setting ? { status: 'error', attempts: MAX_ATTEMPTS, error: GONE_NOTE_JOB } : { status: 'claimed', attempts: 1, error: null });
});
