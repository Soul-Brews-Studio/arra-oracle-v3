// The job list names note ids. The jobs table has no space, so the list for the space asked for looks at the note. The list of every space: tests/plugins/sdk/claimed-notes/.
import { expect, test } from 'bun:test';
import { listJobs } from '@/indexer/jobs-queue.ts';
import { usePrivateKit } from './_private-kit.ts';

const kit = usePrivateKit('list-jobs-private');
function seed() {
  const add = kit.sqlite.prepare("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES (?, ?, 'a', 'ca', ?, 0, ?)");
  ['pub1', 'priv1', 'pub1:entity:0', 'priv1:entity:0', 'gone', 'priv1', 'priv1'].forEach((doc, i) => add.run(`job-${i}`, doc, i % 2 ? 'done' : 'pending', 10 + i));
}
const ids = (filter: Partial<Parameters<typeof listJobs>[1]> = {}) => listJobs(kit.sqlite, { limit: 100, space: 'default', ...filter }).map((row) => row.doc_id);

test('with a private space', () => {
  seed();
  expect(ids()).toEqual(['pub1:entity:0', 'pub1']);
  expect(ids({ limit: 1 })).toEqual(['pub1:entity:0']); // what is left out does not use up the limit
  expect(ids({ status: 'done', modelKey: 'a' })).toEqual([]);
  process.env.ORACLE_PRIVATE_SPACES = 'other, RELIC'; // any case
  kit.sqlite.exec("UPDATE oracle_documents SET tenant_id = 'Relic' WHERE id = 'priv1'");
  expect(ids()).toEqual(['pub1:entity:0', 'pub1']);
});

test('no space asked for: every job', () => {
  seed();
  expect(ids({ space: undefined })).toHaveLength(7);
});

const note = (id: string, tenant: string) => kit.sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1)`).run(id, tenant, `x/${id}.md`);
const job = (doc: string, at: number) => kit.sqlite.prepare("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES (?, ?, 'a', 'ca', 'pending', 0, ?)").run(`j-${doc}`, doc, at);

for (const spaces of ['relic', undefined]) {
  test(`the space that asks sees its own notes only, private spaces: ${spaces ?? 'none'}`, () => {
    if (spaces) process.env.ORACLE_PRIVATE_SPACES = spaces; else delete process.env.ORACLE_PRIVATE_SPACES;
    seed();
    note('open1', 'Blue');
    job('open1', 30); job('open1:entity:k', 31);
    const own = ['pub1:entity:0', 'pub1'];
    expect(ids({ space: 'default' })).toEqual(own);
    expect(ids({ space: 'default', limit: 1 })).toEqual(['pub1:entity:0']); // what is left out does not use up the limit
    expect(ids({ space: 'blue' })).toEqual(['open1:entity:k', 'open1']);
    expect(ids({ space: 'relic' }).some((id) => id.startsWith('pub') || id.startsWith('open'))).toBe(false);
    if (spaces) expect(ids({ space: 'relic' })).toEqual([]); // a private space's own job is not listed either
  });
}

test("a note's own id may hold ':entity:': its own row decides, and without one every note the job can belong to has a say", () => {
  note('pub1:entity:note', 'relic'); note('priv1:entity:open', 'default'); note('pub1:entity:mine', 'default');
  ['pub1:entity:note', 'pub1:entity:note:entity:k', 'priv1:entity:open', 'priv1:entity:open:entity:k', 'pub1:entity:mine:entity:k', 'pub1:entity:mine', 'pub1__chunk_2', 'gone:entity:k'].forEach((doc, i) => job(doc, 40 + i));
  const shown = ['pub1__chunk_2', 'pub1:entity:mine', 'pub1:entity:mine:entity:k', 'priv1:entity:open'];
  expect(ids()).toEqual(shown);
});

test('an id too long or with too many parts to be real is nobody\'s, at once; with a row of its own it is that note\'s', () => {
  const started = performance.now(), many = (n: number) => `pub1${':entity:x'.repeat(n)}`;
  [many(4000), many(17), `pub1${':entity:x'.repeat(16)}`, 'x'.repeat(2049)].forEach((doc, i) => job(doc, 50 + i));
  expect(ids()).toEqual([many(16)]);
  note(many(17), 'default');
  expect(ids()).toEqual([many(16), many(17)]);
  expect(performance.now() - started).toBeLessThan(500);
});
