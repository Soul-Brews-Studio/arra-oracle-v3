// The Thai NER worker: entities the model finds in a Thai document become entity links, a Thai query whose
// words name one boosts that document, and the entity backfill keeps those links instead of fighting them.
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import * as schema from '../../src/db/schema.ts';
import type { OpenThai } from '../../src/nlp/openthai/index.ts';
import { rerankByEntityLinks } from '../../src/search/entity-ranking.ts';
import { queryPointerIndex } from '../../src/search/pointer-index.ts';
import { runEntityBackfillSweep } from '../../src/workers/entity-backfill.ts';
import { pendingThaiDocs, runThaiNerSweep } from '../../src/workers/thai-ner.ts';

const dbs: Database[] = [];
afterEach(() => { while (dbs.length) dbs.pop()?.close(); });

function db(): Database {
  const sqlite = new Database(':memory:');
  migrate(drizzle(sqlite, { schema }), { migrationsFolder: join(import.meta.dir, '../../src/db/migrations') });
  dbs.push(sqlite);
  return sqlite;
}

function seed(sqlite: Database, id: string, content: string, indexedAt = Date.now()) {
  sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at)
    VALUES (?, 'default', 'learning', ?, '[]', ?, ?, ?)`).run(id, `ψ/memory/${id}.md`, indexedAt, indexedAt, indexedAt);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, content, '');
}

// A stand-in for the model: finds the names it is told about, as the NER head would.
function fakeModel(names: Array<[string, string]>): () => Promise<OpenThai> {
  return async () => ({
    analyze: async (texts: string[]) => texts.map((text) => ({
      words: [], sentences: [], clauses: [],
      entities: names.flatMap(([name, label]) => {
        const start = text.indexOf(name);
        return start < 0 ? [] : [{ text: name, label, start, end: start + name.length }];
      }),
    })),
  }) as unknown as OpenThai;
}

const MODEL = fakeModel([['เชียงใหม่', 'LOCATION'], ['กรมอุตุนิยมวิทยา', 'ORGANIZATION'], ['พรุ่งนี้', 'DATE']]);

test('links the Thai entities a document names, and only the linkable types', async () => {
  const sqlite = db();
  seed(sqlite, 'th-1', 'กรมอุตุนิยมวิทยาประกาศเตือนฝนตกหนักในจังหวัดเชียงใหม่พรุ่งนี้');
  seed(sqlite, 'en-1', 'Plain English text about Workers');

  const result = await runThaiNerSweep(sqlite, { force: true, model: MODEL });

  expect(result).toMatchObject({ enabled: true, scanned: 1, withEntities: 1, entities: 2 });
  const keys = sqlite.query<{ k: string }, []>("SELECT entity_key AS k FROM oracle_entity_links WHERE document_id = 'th-1' ORDER BY k").all().map((r) => r.k);
  expect(keys).toEqual(['กรมอุตุนิยมวิทยา', 'เชียงใหม่']);
  expect(pendingThaiDocs(sqlite, 10)).toEqual([]);
});

test('a Thai query naming the entity boosts the document that mentions it', async () => {
  const sqlite = db();
  seed(sqlite, 'th-1', 'ฝนตกหนักในจังหวัดเชียงใหม่');
  seed(sqlite, 'th-2', 'ฝนตกหนักในภาคใต้');
  await runThaiNerSweep(sqlite, { force: true, model: MODEL });

  const ranked = rerankByEntityLinks(sqlite, [{ id: 'th-2', score: 0.5 }, { id: 'th-1', score: 0.5 }], 'ฝนตกที่เชียงใหม่');

  expect(ranked[0]).toMatchObject({ id: 'th-1', entity_matches: ['เชียงใหม่'] });
});

test('a Thai name finds the document through the pointer index, with no FTS hit at all', async () => {
  const sqlite = db();
  seed(sqlite, 'th-1', 'ประชุมกับกรมอุตุนิยมวิทยาเรื่องเรดาร์');
  seed(sqlite, 'th-2', 'ประชุมเรื่องอื่น');
  await runThaiNerSweep(sqlite, { force: true, model: MODEL });

  const hits = queryPointerIndex(sqlite, { query: 'งานของกรมอุตุนิยมวิทยาปีนี้', tenantId: 'default' });

  expect(hits.map((h) => h.id)).toEqual(['th-1']);
});

test('a re-indexed document is read again; the entity backfill keeps the Thai links', async () => {
  const sqlite = db();
  seed(sqlite, 'th-1', 'สำนักงานที่เชียงใหม่', 1_000);
  await runThaiNerSweep(sqlite, { force: true, model: MODEL });
  sqlite.prepare("UPDATE oracle_documents SET indexed_at = ? WHERE id = 'th-1'").run(Date.now() + 60_000);
  expect(pendingThaiDocs(sqlite, 10).map((d) => d.id)).toEqual(['th-1']);

  const backfill = await runEntityBackfillSweep(sqlite, { force: true, dryRunOnly: true, models: () => ({}) });
  expect(backfill.dryRun.linkDocsMissing).toBe(0);
});

test('without the model the sweep says so and writes nothing', async () => {
  const sqlite = db();
  seed(sqlite, 'th-1', 'จังหวัดเชียงใหม่');
  const result = await runThaiNerSweep(sqlite, { force: true, model: async () => null });
  expect(result.error).toContain('not installed');
  expect(sqlite.query('SELECT COUNT(*) AS n FROM oracle_thai_entities').get()).toEqual({ n: 0 });
});

test('the pending scan reads metadata only, never every row text (a GLOB over FTS held /api/health for 75 s)', async () => {
  const code = await Bun.file(join(import.meta.dir, '../../src/workers/thai-ner.ts')).text();
  expect(code.split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*')).join('\n')).not.toMatch(/GLOB/);
  const sqlite = db();
  seed(sqlite, 'en-1', 'English only');
  seed(sqlite, 'th-1', 'จังหวัดเชียงใหม่');
  expect(pendingThaiDocs(sqlite, 10).map((d) => d.id)).toEqual(['th-1']);
  expect(pendingThaiDocs(sqlite, 10).map((d) => d.id)).toEqual(['th-1']);   // en-1 was marked done, not re-read
  expect(sqlite.query("SELECT entities FROM oracle_thai_entities WHERE document_id = 'en-1'").get()).toEqual({ entities: '[]' });
});
