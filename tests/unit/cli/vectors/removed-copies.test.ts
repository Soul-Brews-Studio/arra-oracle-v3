// The vector of a removed copy holds its text and has no row any more. Its id is written down with the removal, taken out of
// every store by the move or by `vectors purge-private`, and counted until every store has answered. Until then nobody finds it.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, dbPath, fileOf, longText, move, oldNote, plan, repoRoot, root, runWithTenant, seed, write } from '@tests/_support/move-notes-kit.ts';
import { fakeStore } from '@tests/unit/scripts/private-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { noteVectorsToRemove, vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { tenantFilterHits } from '@/routes/vector/tenant-filter-hits.ts';

const { sqlite } = dbMod;
const id = 'learning_2026-12-03_mossgate', copyId = `${id}_0`;
const models = { a: { collection: 'a', model: 'x' }, b: { collection: 'b', model: 'y' } } as never;
const left = () => countPrivateLeft(sqlite, repoRoot);
beforeEach(() => {
  clear();
  sqlite.exec("DELETE FROM settings WHERE key = 'private_vectors_to_remove'");
  oldNote(id, 'the mossgate words');
  seed({ id: copyId, sourceFile: fileOf(id), createdBy: 'indexer', content: 'the mossgate words' });
  seed({ id: 'open', sourceFile: 'ψ/memory/open.md', createdBy: 'indexer', file: true });
});
const stores = () => ({ a: fakeStore([copyId, 'open']), b: fakeStore([copyId, 'open']), a_entities: fakeStore([`${copyId}:entity:0`, 'open:entity:0']), b_entities: fakeStore([]) }) as Record<string, ReturnType<typeof fakeStore>>;
const purge = (all: Record<string, unknown>, more = {}) => runPurgePrivate({ sqlite, models, createStore: (preset) => all[preset.collection] as never, apply: true, onlyRemoved: true, ...more });

test('the move writes the ids down; every configured store and its entities lose them; then the count is 0', async () => {
  expect(plan().stale.length + plan().files[0]!.copies.length).toBe(1);
  move();
  expect(vectorsToRemove(sqlite)).toEqual([copyId]);
  expect(left()).toMatchObject({ copies: 0, files: 0, vectors: 1 });
  const all = stores();
  const report = await purge(all);
  expect(report.models.map((model) => model.deleted)).toEqual([2, 1]);
  expect([all.a!.ids(), all.b!.ids(), all.a_entities!.ids()]).toEqual([['open'], ['open'], ['open:entity:0']]);
  expect(left().vectors).toBe(0);
});

test('an index run that takes a copy out writes its id down too', async () => {
  await reindex();
  expect(left()).toMatchObject({ copies: 0, vectors: 1 });
  expect(vectorsToRemove(sqlite)).toEqual([copyId]);
});

const IDS = [copyId, `${copyId}__chunk_1`, `${copyId}:entity:0`, 'open', 'open__chunk_1', 'from-a-store-of-others'], WHO = [undefined, 'default', '*', 'cedar', 'relic'], KINDS = ['shared', 'own', 'plugin'] as const;
const shown = () => WHO.flatMap((who) => KINDS.flatMap((kind) => runWithTenant(who, () => tenantFilterHits(IDS.map((one) => ({ id: one, metadata: { tenant_id: 'default' } })), (hit) => hit.id, (hit) => hit.metadata, kind)).map((hit) => hit.id)));
for (const [what, takesOut] of Object.entries({ 'an index run of the default space': () => reindex(), 'the move': async () => move() })) test(`${what} took a copy out: nobody finds its vectors, and everything else is found as before`, async () => {
  const before = shown();
  await takesOut();
  expect([vectorsToRemove(sqlite), shown().filter((one) => one.startsWith(copyId)), shown().length]).toEqual([[copyId], [], before.length]);
});

const QUAY = path.join(root, 'quay-pages'), page = (at: string) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, `# Quay\n\n${longText('quayside')}\n\n## The note\n\n${longText('mossgate')}\n`); };
const GONE: Record<string, { at: string; run: () => Promise<unknown>; by: string }> = {
  'of the notes folder': { at: path.join(repoRoot, 'ψ/memory/learnings/2026-12-05_quay.md'), run: () => reindex(), by: 'indexer' },
  'mined out of another folder, and empty now': { at: path.join(QUAY, 'quay.md'), run: () => mineFolder({ dir: QUAY, dbPath }), by: 'mine' },
};
for (const [what, { at, run, by }] of Object.entries(GONE)) test(`a page ${what} was closed for the words of a private note in it, and the run after it is gone takes its rows out: nobody finds their vectors`, async () => {
  clear(); fs.rmSync(QUAY, { recursive: true, force: true }); oldNote(id, longText('mossgate')); for (const n of [1, 2, 3, 4, 5, 6]) write(`ψ/memory/learnings/2026-12-0${n}_bread.md`, `# Bread ${n}\n\n${longText(`bread${n}`)}\n`);
  page(at); const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; // an older build
  try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } refreshClosed(sqlite, repoRoot);
  const ids = (sqlite.query("SELECT id FROM oracle_documents WHERE source_file LIKE '%quay.md' AND created_by = ?").all(by) as Array<{ id: string }>).map((row) => row.id), closed = () => ids.filter((one) => !closedAmong(sqlite, [one]).size);
  expect([ids.length > 0, closed()]).toEqual([true, []]);
  if (by === 'mine') fs.writeFileSync(at, ''); else fs.unlinkSync(at);
  await run();
  expect([sqlite.query("SELECT id FROM oracle_documents WHERE source_file LIKE '%quay.md' AND created_by = ?").all(by), closed()]).toEqual([[], []]);
});

test('a store that cannot be reached: the record stays, also when only one model was asked', async () => {
  move();
  const all = stores(), dead = { ...fakeStore([]), connect: async () => { throw new Error('connect ECONNREFUSED'); } };
  await expect(purge({ ...all, b: dead })).rejects.toThrow('ECONNREFUSED');
  expect(left().vectors).toBe(1);
  await purge(all, { model: 'a' });
  expect(left().vectors).toBe(1);
  await purge(all, { apply: false });
  expect(all.b!.ids()).toContain(copyId);
  await purge(all);
  expect(left().vectors).toBe(0);
});

test('an id the default space gave to a note of its own since: it is open, and stays written down until the old vector is gone', () => {
  move();
  seed({ id: copyId, sourceFile: 'ψ/memory/new.md', createdBy: 'oracle_learn' });
  expect([vectorsToRemove(sqlite), [...closedAmong(sqlite, [copyId])], left().vectors]).toEqual([[copyId], [], 1]); // whose a vector of it is, its words say: whose-a-vector-is.test.ts
  noteVectorsToRemove(sqlite, ['open', 'gone']); // the first is a page of its own, open
  expect([...closedAmong(sqlite, ['open', 'open__chunk_1', 'gone__chunk_1'])]).toEqual(['gone__chunk_1']);
});
