/** The index, the list of vectors and the vectors themselves name the same notes, whatever became of a note, and also after a power cut in the middle. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { change, dataDir, look } from '@tests/_support/own-index.ts';

const embedder = madeUpEmbedder(), support = (name: string) => path.resolve(import.meta.dir, '../../_support', name);
afterAll(() => embedder.stop());

async function store<T>(own: OwnArra, work: (table: any) => Promise<T>): Promise<T> {
  const lance = await import('@lancedb/lancedb'), db = await lance.connect(path.join(dataDir(own), 'lancedb'));
  try { return await work(await db.openTable((await db.tableNames())[0]!)); } finally { db.close(); }
}
const vectors = (own: OwnArra) => store(own, async (table) => (await table.query().select(['id']).toArray()).map((row: { id: string }) => row.id).sort() as string[]);
const ids = (own: OwnArra, sql: string) => look<{ id: string }>(own, sql).map(({ id }) => id).sort();
const notes = (own: OwnArra) => ids(own, 'SELECT id FROM oracle_documents'), lines = (own: OwnArra) => ids(own, 'SELECT chunk_id AS id FROM vector_index_manifest');
const mark = (own: OwnArra) => look<{ value: string }>(own, "SELECT value FROM settings WHERE key = 'own_vectors_left'")[0]?.value ?? '';
async function same(own: OwnArra, many: number): Promise<void> {
  const known = notes(own);
  expect(known).toHaveLength(many);
  const worth = ids(own, "SELECT chunk_id AS id FROM vector_index_manifest WHERE content_hash LIKE 'sha256:%'"); // a short piece of a long note gets no vector
  expect({ lines: lines(own), vectors: await vectors(own), mark: mark(own) }).toEqual({ lines: known, vectors: worth, mark: '' });
}
async function withNotes(name: string): Promise<OwnArra> {
  const own = ownArra(`forget-vectors-${name}`, { embedder: embedder.url });
  for (let n = 1; n <= 5; n++) own.put(`notes/n${n}.md`, `Duck number${n} lays eggs near pond${n}.\n`);
  own.put('other/goose.md', 'The goose sleeps in the chapel.\n');
  await own.arra(['notes']);
  await own.arra(['other']);
  await same(own, 6);
  return own;
}
const ask = (own: OwnArra) => own.arra(['where do ducks lay eggs']);

test('after forget, a change, a move, a file taken away, and a folder forgotten', async () => {
  const own = await withNotes('ways'), at = (name: string) => path.join(own.home, name);
  await own.arra(['remember', 'The well is dry.']);
  await own.arra(['is the well dry']); // it stands first in the answer: `that`
  await same(own, 7);
  expect((await own.arra(['forget', 'that'])).out).toStartWith('Forgotten: The well is dry.');
  const now = 6;
  await same(own, now);
  fs.writeFileSync(at('notes/n1.md'), `The duck moved to the lake.\n\n${'It swims and swims and dives. '.repeat(60)}\n`);
  await ask(own);
  const long = notes(own).length;
  expect(long).toBeGreaterThan(now);
  await same(own, long);
  fs.writeFileSync(at('notes/n1.md'), 'The duck moved to the river.\n');
  await ask(own);
  await same(own, now);
  fs.renameSync(at('notes/n2.md'), at('notes/moved.md'));
  await ask(own);
  await same(own, now);
  fs.renameSync(at('notes/n3.md'), at('away.md'));
  await ask(own);
  await same(own, now - 1);
  expect((await own.arra(['forget', 'other'])).code).toBe(0);
  await same(own, now - 2);
}, 60_000);

for (const cut of ['rows', 'line']) {
  for (const [how, next] of [['the next question', ask], ['arra', (own: OwnArra) => own.arra([])]] as const) {
    test(`stopped when ${cut === 'rows' ? 'only its rows are gone' : 'its line in the list is left'}: ${how} ends it`, async () => {
      const own = await withNotes(`${cut}-${how === 'arra' ? 'arra' : 'ask'}`), log = path.join(own.home, 'killed');
      const { code } = await own.arra(['forget', 'other'], { preload: support('kill-at.ts'), env: { KILL_AT: cut, KILL_LOG: log } });
      expect([code, fs.existsSync(log)]).toEqual([137, true]);
      expect([notes(own).length, lines(own).length, (await vectors(own)).length]).toEqual([5, 6, cut === 'rows' ? 6 : 5]);
      expect(mark(own)).toBe('yes');
      await next(own);
      await same(own, 5);
    });
  }
}

test('a second removal does not take the mark of a stopped one away', async () => {
  const own = await withNotes('twice');
  await own.arra(['forget', 'other'], { preload: support('kill-at.ts'), env: { KILL_AT: 'rows', KILL_LOG: path.join(own.home, 'killed') } });
  await own.arra(['forget', 'notes']);
  expect([notes(own), mark(own)]).toEqual([[], 'yes']);
  await ask(own);
  await same(own, 0);
});

test('a vector without a line and without a note goes when arra is typed, and one of a note stays', async () => {
  const own = await withNotes('no-line'), [gone] = ids(own, "SELECT id FROM oracle_documents WHERE source_file LIKE '%goose.md'");
  change(own, `DELETE FROM vector_index_manifest WHERE chunk_id = '${gone}'`);
  await own.arra(['forget', 'other']);
  expect(await vectors(own)).toContain(gone!);
  await own.arra([]);
  await same(own, 5);
});

test('when the store refuses the clean-up nothing else goes, arra still answers, and the next one does it', async () => {
  const own = await withNotes('refused'), [gone] = ids(own, "SELECT id FROM oracle_documents WHERE source_file LIKE '%goose.md'"), refuse = { preload: support('no-vector-goes.ts') };
  const without = (line: string) => change(own, `${line} DELETE FROM oracle_fts WHERE rowid IN (SELECT id FROM oracle_fts_content WHERE c0 = '${gone}'); DELETE FROM oracle_documents WHERE id = '${gone}';`);
  const before = await vectors(own), asked = embedder.given.length;
  without(`DELETE FROM vector_index_manifest WHERE chunk_id = '${gone}';`);
  fs.renameSync(path.join(own.home, 'other/goose.md'), path.join(own.home, 'away.md'));
  expect((await own.arra([], refuse)).code).toBe(0);
  expect(embedder.given.length - asked).toBe(0); // thrown away and made anew they would look the same
  expect(await vectors(own)).toEqual(before);
  change(own, `INSERT INTO vector_index_manifest SELECT replace(id, chunk_id, '${gone}'), '${gone}', source_file, model_key, content_hash, updated_at, indexed_at FROM vector_index_manifest LIMIT 1`);
  expect((await own.arra([], refuse)).code).toBe(0); // with a line and without a note: the other way to it
  expect((await ask(own)).out).toContain('eggs');
  expect(await vectors(own)).toEqual(before);
  await own.arra([]);
  await same(own, 5);
});
