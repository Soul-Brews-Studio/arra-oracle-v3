// What a caller typed and what a note says stay off the console (#3456) when an MCP tool runs, on success and on an error.
import { afterAll, expect, test } from 'bun:test';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { ctx, dbMod, mcpSession, remember, restoreEnv, runWithTenant } from '@tests/_support/tier-tool-kit.ts';
import { handleSearch } from '@/tools/search/handler.ts';

afterAll(restoreEnv);
const NOTE = 'quillwort', ASKED = 'saxifrage', TYPED = 'marshmallow';
const mcp = await mcpSession();
afterAll(mcp.close);
const quoting = { name: 'broken', connect: async () => {}, close: async () => {}, addDocuments: async (docs: Array<{ document: string }>) => { throw new Error(`HTTP 422: ${JSON.stringify(docs)}`); },
  query: async (text: string) => { throw new Error(`HTTP 422: {"input":"${text}"}`); }, getStats: async () => ({ count: 0 }) };

/** The console of one call; the answer is checked so that a call refused early does not pass as silent. */
async function printed(name: string, args: Record<string, unknown>, failed = false) {
  let answer: any;
  const text = await consoleOf(async () => { answer = await mcp.call(name, args); });
  expect([name, answer.isError === true, answer.content[0].text]).toEqual([name, failed, expect.any(String)]);
  return text;
}

test.each([undefined, 'cedar', 'relic'])('oracle_search in space %s: ids in the row, no text in the row or on the console', async (space) => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  process.env.ORACLE_VECTOR_ENABLED = '1';
  const id = `marked-${space ?? 'default'}`, now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id, tenantId: space ?? 'default', type: 'learning', sourceFile: `ψ/memory/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now }).run();
  dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `${NOTE} beside ${ASKED}`, '');
  for (const mode of ['fts', 'hybrid'] as const) {
    let answer = '';
    const text = await consoleOf(async () => { answer = (await runWithTenant(space, () => handleSearch({ ...ctx, vectorStore: quoting as any }, { query: ASKED, mode }))).content[0].text; });
    expect(answer).toContain(NOTE);
    expect(text).toContain(`query=${ASKED.length} chars`);
    if (mode === 'hybrid' && space !== 'relic') expect(text).toContain('[Vector ERROR] Error (HTTP 422;'); // the store was asked and quoted the question
    for (const word of [NOTE, ASKED]) expect(text).not.toContain(word);
  }
  const row = dbMod.sqlite.prepare('SELECT query, results FROM search_log WHERE tenant_id = ? ORDER BY id DESC LIMIT 1').get(space ?? 'default') as { query: string; results: string };
  expect(row.query).toBe(ASKED);
  expect(row.results).toContain(id);
  expect(row.results).not.toContain(NOTE);
  delete process.env.ORACLE_PRIVATE_SPACES;
  delete process.env.ORACLE_VECTOR_ENABLED;
});

test('oracle_search over an MCP session prints no text', async () => {
  expect(await printed('oracle_search', { query: TYPED, mode: 'fts' })).not.toContain(TYPED);
  expect(await printed('oracle_search', { query: TYPED, type: TYPED }, true)).not.toContain(TYPED);
});

test('oracle_learn and oracle_remember', async () => {
  expect(await printed('oracle_learn', { pattern: `${TYPED} grows by the water` })).not.toContain(TYPED);
  expect(await printed('oracle_learn', { pattern: `${TYPED} again`, type: TYPED }, true)).not.toContain(TYPED);
  expect(await printed('oracle_remember', { text: `${TYPED} in the memory tier`, said_by: 'ann' })).not.toContain(TYPED);
  expect(await printed('oracle_remember', { text: `${TYPED} without a speaker` }, true)).not.toContain(TYPED);
});

test('a learn whose embedder answers with the text it was sent', async () => {
  const factory = await import('@/vector/factory.ts');
  const { spyOn } = await import('bun:test');
  const spy = spyOn(factory, 'ensureVectorStoreConnected').mockResolvedValue(quoting as any);
  delete process.env.ORACLE_INDEXER_ENQUEUE;
  try {
    let saved: any;
    const text = await consoleOf(async () => { saved = await remember({ text: `${TYPED} with a broken embedder`, said_by: 'ann' }); });
    expect(saved.content[0].text).toContain('HTTP 422'); // the failure did happen, and its caller is told
    expect(text).toContain('HTTP 422');
    expect(text).not.toContain(TYPED);
  } finally { spy.mockRestore(); process.env.ORACLE_INDEXER_ENQUEUE = '1'; }
});

test('oracle_trace, oracle_trace_get, oracle_handoff and oracle_reflect', async () => {
  expect(await printed('oracle_trace', { query: TYPED })).not.toContain(TYPED);
  expect(await printed('oracle_trace', { query: TYPED, parentTraceId: TYPED }, true)).not.toContain(TYPED);
  const { traceId } = dbMod.sqlite.prepare('SELECT trace_id AS traceId FROM trace_log WHERE query = ? LIMIT 1').get(TYPED) as { traceId: string };
  expect(await printed('oracle_trace_get', { traceId })).not.toContain(TYPED);
  expect(await printed('oracle_handoff', { content: `${TYPED} for the next session` })).not.toContain(TYPED);
  expect(await printed('oracle_handoff', { content: TYPED, slug: { a: TYPED } }, true)).not.toContain(TYPED);
  expect(await printed('oracle_reflect', { note: TYPED })).not.toContain(TYPED);
});
