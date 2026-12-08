/** core:document-learned fires for oracle_learn over MCP and for POST /api/learn, not only for host.documents.learn. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const savedEnqueue = process.env.ORACLE_INDEXER_ENQUEUE;
beforeAll(async () => { process.env.ORACLE_INDEXER_ENQUEUE = '1'; env = await openSdkTestDb(); });
afterAll(() => {
  if (savedEnqueue === undefined) delete process.env.ORACLE_INDEXER_ENQUEUE; else process.env.ORACLE_INDEXER_ENQUEUE = savedEnqueue;
  env.close();
});

test('oracle_learn over MCP announces core:document-learned', async () => {
  const { createHostEvents, dropPluginSubscriptions } = await import('@/plugins/sdk/events.ts');
  const { mcpToolByName } = await import('@/tools/mcp-manifest.ts');
  const heard: Array<{ id: string; pattern: string }> = [];
  createHostEvents('watch').on('core:document-learned', (p) => { heard.push(p as never); });
  try {
    const ctx = { db: env.dbMod.db, sqlite: env.dbMod.sqlite, repoRoot: env.repoRoot, vectorStatus: 'connected', version: 'test' } as never;
    const response = await mcpToolByName.get('oracle_learn')!.handler({ pattern: 'Learned over MCP.' }, { version: 't', getToolCtx: async () => ctx });
    const { id } = JSON.parse(response.content[0].text) as { id: string };
    await Bun.sleep(5);
    expect(heard.map((h) => [h.id, h.pattern])).toEqual([[id, 'Learned over MCP.']]);
  } finally { dropPluginSubscriptions('watch'); }
});

test('POST /api/learn announces core:document-learned; a refused learn announces nothing', async () => {
  const { createHostEvents, dropPluginSubscriptions } = await import('@/plugins/sdk/events.ts');
  const { createLearning } = await import('@/routes/learn/crud.ts');
  const heard: unknown[] = [];
  createHostEvents('watch').on('core:document-learned', (p) => { heard.push(p); });
  try {
    expect(createLearning({ pattern: '   ' } as never).status).toBe(400);
    const ok = createLearning({ pattern: 'Learned over HTTP.', concepts: ['sdk'] } as never);
    expect(ok.status).toBe(200);
    await Bun.sleep(5);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({ id: (ok.body as { id: string }).id, pattern: 'Learned over HTTP.' });
  } finally { dropPluginSubscriptions('watch'); }
});
