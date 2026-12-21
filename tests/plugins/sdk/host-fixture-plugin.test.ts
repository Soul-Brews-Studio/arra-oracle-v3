/** A real fixture plugin (fixtures/host-probe) receives ctx.host and uses db, documents, events, settings, tenant, config. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import { FIXTURES, openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let runtime: Awaited<ReturnType<typeof import('@/plugins/unified-loader.ts').loadUnifiedPlugins>>;
const warnings: string[] = [];

beforeAll(async () => {
  env = await openSdkTestDb();
  const { loadUnifiedPlugins } = await import('@/plugins/unified-loader.ts');
  runtime = await loadUnifiedPlugins({ dirs: [FIXTURES], warn: (m) => warnings.push(m) });
});
afterAll(() => env.close());

async function probe() {
  const result = await runtime.callMcpTool('host_probe') as { ok: boolean; body: any; error?: unknown };
  expect(result.error).toBeUndefined();
  return result.body;
}

describe('ctx.host in a fixture plugin', () => {
  test('the plugin loads clean', () => {
    expect(warnings).toEqual([]);
    expect(runtime.pluginStatuses().find((s) => s.name === 'host-probe')).toEqual({ name: 'host-probe', status: 'ok' });
  });

  test('holds exactly the members the manifest named, plus the always-on ones', async () => {
    const body = await probe();
    expect(body.members).toEqual(['audit', 'config', 'db', 'documents', 'entities', 'events', 'indexing', 'llm', 'log', 'plugin', 'sdk', 'settings', 'tenant', 'vector']);
    expect(body.sdk).toBe('0.2.9');
    expect(body.hasLog).toBe(true);
    expect(body.hasNothing).toBe(false);
    expect(body.plugin).toEqual({ name: 'host-probe', version: '1.0.0' });
    expect(body.dataDirExists).toBe(true);
    expect(fs.existsSync(`${env.root}/data/plugins/host-probe`)).toBe(true);
  });

  test('host.db reads core tables', async () => {
    const body = await probe();
    expect(body.count).toBe(2);
    expect(body.ids).toEqual(['doc-other', 'doc-widget']);
  });

  test('host.documents.search finds what is in the index; get and list answer', async () => {
    const body = await probe();
    expect(body.search.results.map((r: { id: string }) => r.id)).toEqual(['doc-widget']);
    expect(body.doc.source_file).toBe('ψ/memory/doc-widget.md');
    expect(body.list.documents.length).toBe(2);
  });

  test('host.events: own topics are namespaced, unsubscribe works', async () => {
    const body = await probe();
    expect(body.listeners).toBe(1);
    expect(body.heard).toEqual([{ n: 1 }]);
  });

  test('host.settings persist across calls, scoped to the plugin', async () => {
    const first = await probe();
    const second = await probe();
    expect(second.visits).toBe(first.visits + 1);
    const row = env.dbMod.sqlite.prepare("SELECT value FROM settings WHERE key = 'plugin:host-probe:visits'").get() as { value: string };
    expect(JSON.parse(row.value)).toBe(second.visits);
  });

  test('host.tenant answers the active tenant', async () => {
    const body = await probe();
    expect(body.tenant).toEqual({ id: 'default', where: { clause: 'AND d.tenant_id = ?', params: ['default'] } });
  });

  test('host.config.get() and ctx.config are the manifest config, and signal is live', async () => {
    const body = await probe();
    expect(body.ctxConfig).toEqual({ greeting: 'hello', limit: 3 });
    expect(body.hostConfig).toEqual({ greeting: 'hello', limit: 3 });
    expect(body.signalAborted).toBe(false);
  });

  test('vector, entities, bumpUsage, audit, indexing and llm work from inside the plugin (#3153)', async () => {
    const { setHostVectorBackend } = await import('@/plugins/sdk/vector.ts');
    const { setHostLlmClient } = await import('@/plugins/sdk/llm.ts');
    const { entityKey } = await import('@/search/entity-ranking.ts');
    const now = Date.now();
    env.dbMod.sqlite.prepare('INSERT INTO oracle_entity_links (id, tenant_id, document_id, entity, entity_key, weight, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('l1', 'default', 'doc-widget', 'Widget', entityKey('Widget'), 1, now, now);
    const hits = { ids: ['doc-widget'], documents: ['Widget handbook'], metadatas: [{}], distances: [0.2] };
    setHostVectorBackend({ models: () => ({ 'probe-model': { collection: 'probe_col', model: 'm' } }), store: async () => ({ query: async () => hits, addDocuments: async () => { throw new Error('must not be reached'); } }), embedder: () => ({ embed: async () => [] }) } as never);
    setHostLlmClient(() => async (prompt) => `echo:${prompt.question}`);
    try {
      const result = await runtime.callMcpTool('host_probe_ports') as { ok: boolean; body: any; error?: unknown };
      expect(result.error).toBeUndefined();
      const body = result.body;
      expect(body.models).toEqual({ 'probe-model': { collection: 'probe_col', model: 'm' } });
      expect(body.hits).toEqual(hits);
      expect(body.writeRefused).toContain('cannot write vectors');
      expect(body.signals).toEqual([['doc-widget', { score: 1, matches: ['Widget'] }]]);
      expect(body.bumped).toBe(1);
      expect(env.dbMod.sqlite.prepare("SELECT usage_count AS n FROM oracle_documents WHERE id = 'doc-widget'").get()).toEqual({ n: 1 });
      expect(env.dbMod.sqlite.prepare('SELECT who, what FROM audit_log').all()).toEqual([{ who: 'plugin:host-probe', what: '{"type":"probe","who":"someone"}' }]);
      expect(body.audit.id).toBeGreaterThan(0);
      expect(body.queued.errors).toEqual([]);
      expect(body.queued.jobs.map((j: { docId: string; modelKey: string }) => `${j.docId}/${j.modelKey}`)).toEqual(['doc-widget/probe-model']);
      expect(env.dbMod.sqlite.prepare('SELECT doc_id AS doc, status FROM indexing_jobs').all()).toEqual([{ doc: 'doc-widget', status: 'pending' }]);
      expect(body.answer).toBe('echo:hi?');
      expect(body.llmAvailable).toBe(true);
      expect(body.tenantNow).toBeNull();
    } finally { setHostVectorBackend(null); setHostLlmClient(null); }
  });

  test('host.db refuses a write when the manifest did not ask for it', async () => {
    const result = await runtime.callMcpTool('host_probe_write') as { ok: boolean; error: string };
    expect(result.ok).toBe(false);
    expect(result.error).toContain('cannot write');
    expect(env.dbMod.sqlite.prepare("SELECT COUNT(*) AS n FROM oracle_documents WHERE id = 'doc-widget'").get()).toEqual({ n: 1 });
  });
});
