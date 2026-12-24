// A private space's note never reaches the shared vector store or the embedder through the job queue (#3383, #3436).
import { expect, test } from 'bun:test';
import { MAX_ATTEMPTS } from '@/indexer/jobs.ts';
import { newHost, ownersList, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();
const ENDED = { status: 'error', attempts: MAX_ATTEMPTS, error: 'private space: keyword search only, no vector' };

test.each([['as configured', 'cedar', 'cedar'], ['the setting in capitals', 'cedar', 'CEDAR'], ['the row in capitals', 'Cedar', 'cedar']])('a job queued before the space became private, %s: not claimed, no text, ended with the reason', async (_what, space, setting) => {
  kit.note('p1', space); kit.note('d1', 'default'); kit.job('jp', 'p1'); kit.job('jd', 'd1');
  process.env.ORACLE_PRIVATE_SPACES = setting;
  const host = newHost();
  expect(await workBatch(host)).toEqual(['words of d1']);
  expect([...kit.stored.keys()]).toEqual(['d1']);
  expect(kit.row('jp')).toEqual(ENDED);
  expect(await host.indexing!.docText('p1')).toBeNull();
});

test('an ended job stays ended, also when a worker writes over its reason', async () => {
  kit.note('p1', 'cedar'); kit.job('jp', 'p1');
  process.env.ORACLE_PRIVATE_SPACES = 'cedar';
  const host = newHost();
  expect(await host.indexing!.claim('m', 10)).toEqual([]);
  await host.indexing!.fail('jp', 'something else');
  kit.run('UPDATE indexing_jobs SET finished_at = 1');
  expect(await host.indexing!.claim('m', 10)).toEqual([]);
  expect(kit.row('jp')).toEqual({ ...ENDED, error: 'something else' }); // not even taken and ended once more
});

test('the list shows that a job is private, and not whose or which note', async () => {
  kit.note('p1', 'cedar'); kit.job('jp', 'p1'); kit.job('jq', 'p1:entity:0');
  kit.run("UPDATE indexing_jobs SET status = 'error', error = 'Refusing to store p1' WHERE id = 'jp'");
  process.env.ORACLE_PRIVATE_SPACES = 'cedar';
  const rows = await ownersList(newHost());
  expect(rows.map(({ id, doc_id, error }) => ({ id, doc_id, error }))).toEqual([
    { id: 'jq', doc_id: '(private)', error: null }, { id: 'jp', doc_id: '(private)', error: ENDED.error },
  ]);
  expect(JSON.stringify(rows)).not.toMatch(/p1|cedar/);
  expect(await newHost().indexing!.list()).toEqual([]); // for anybody else it is the list of the default space
});
