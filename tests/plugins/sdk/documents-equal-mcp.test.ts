/** host.documents returns what oracle_search / oracle_read / oracle_list / oracle_learn / oracle_supersede return, for the same input. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let docs: ReturnType<typeof import('@/plugins/sdk/documents.ts').createHostDocuments>;
let ctx: import('@/tools/types.ts').ToolContext;
const savedEnqueue = process.env.ORACLE_INDEXER_ENQUEUE;

const textOf = (response: { content: Array<{ text: string }> }) => JSON.parse(response.content[0].text);
/** Search and learn put timings and clocks in their answer; the rest must match to the byte. */
const stable = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (key, v) => (/^(search_time_ms|searchTime|time|took|elapsed|duration)/i.test(key) ? undefined : v)));

beforeAll(async () => {
  process.env.ORACLE_INDEXER_ENQUEUE = '1'; // learn queues its embedding: no vector engine in a unit test
  env = await openSdkTestDb();
  ctx = { db: env.dbMod.db, sqlite: env.dbMod.sqlite, repoRoot: env.repoRoot, vectorStatus: 'connected', version: 'test' } as never;
  const mod = await import('@/plugins/sdk/documents.ts');
  mod.setHostDocumentsContext(async () => ctx);
  docs = mod.createHostDocuments({ search: true, get: true, list: true, learn: true, supersede: true });
});
afterAll(() => {
  if (savedEnqueue === undefined) delete process.env.ORACLE_INDEXER_ENQUEUE; else process.env.ORACLE_INDEXER_ENQUEUE = savedEnqueue;
  env.close();
});

describe('host.documents equals the MCP tools', () => {
  test('search', async () => {
    const { handleSearch } = await import('@/tools/search.ts');
    const viaTool = textOf(await handleSearch(ctx, { query: 'widget', mode: 'fts', limit: 5 }));
    const viaHost = await docs.search!('widget', { mode: 'fts', limit: 5 });
    expect(viaHost).not.toEqual({});
    expect((viaHost as { results: unknown[] }).results.length).toBe(1);
    expect(stable(viaHost)).toEqual(stable(viaTool));
  });

  test('read', async () => {
    const { handleRead } = await import('@/tools/read.ts');
    expect(await docs.get!('doc-widget')).toEqual(textOf(await handleRead(ctx, { id: 'doc-widget' })));
  });

  test('list', async () => {
    const { handleList } = await import('@/tools/list.ts');
    expect(await docs.list!({ limit: 1, offset: 1 })).toEqual(textOf(await handleList(ctx, { limit: 1, offset: 1 })));
  });

  test('a tool error becomes a throw with the tool\'s own words, whether the tool threw or answered isError', async () => {
    await expect(docs.list!({ limit: 0 })).rejects.toThrow('limit must be between 1 and 100');
    await expect(docs.get!('no-such-doc')).rejects.toThrow('Document not found: no-such-doc'); // handleRead answers { isError: true }
  });

  test('learn keeps the psi file the tool writes, and announces core:document-learned', async () => {
    const { createHostEvents, dropPluginSubscriptions } = await import('@/plugins/sdk/events.ts');
    const heard: Array<Record<string, unknown>> = [];
    createHostEvents('watch').on('core:document-learned', (p) => { heard.push(p as Record<string, unknown>); });
    try {
      const out = await docs.learn!({ pattern: 'Gadgets are green.', concepts: ['sdk'], project: 'github.com/acme/gadgets' }) as { success: boolean; id: string; file: string };
      expect(out.success).toBe(true);
      expect(fs.existsSync(out.file)).toBe(true);
      expect(fs.readFileSync(out.file, 'utf-8')).toContain('Gadgets are green.');
      expect(env.dbMod.sqlite.prepare('SELECT id FROM oracle_fts WHERE id = ?').get(out.id)).toEqual({ id: out.id });
      await Bun.sleep(5);
      expect(heard).toEqual([{ id: out.id, file: out.file, pattern: 'Gadgets are green.', project: 'github.com/acme/gadgets' }]);
    } finally { dropPluginSubscriptions('watch'); }
  });

  test('supersede marks the old document and announces core:document-superseded', async () => {
    const { createHostEvents, dropPluginSubscriptions } = await import('@/plugins/sdk/events.ts');
    const heard: unknown[] = [];
    createHostEvents('watch').on('core:document-superseded', (p) => { heard.push(p); });
    try {
      const out = await docs.supersede!('doc-other', 'doc-widget', 'newer') as { success: boolean; old_id: string };
      expect(out).toMatchObject({ success: true, old_id: 'doc-other', new_id: 'doc-widget', reason: 'newer' });
      await Bun.sleep(5);
      expect(heard).toEqual([{ oldId: 'doc-other', newId: 'doc-widget', reason: 'newer' }]);
      await expect(docs.supersede!('nope', 'doc-widget')).rejects.toThrow();
    } finally { dropPluginSubscriptions('watch'); }
  });

  test('only the calls the manifest named exist', async () => {
    const { createHostDocuments } = await import('@/plugins/sdk/documents.ts');
    const some = createHostDocuments({ search: true, get: false, list: false, learn: false, supersede: false });
    expect(Object.keys(some)).toEqual(['search']);
  });
});
