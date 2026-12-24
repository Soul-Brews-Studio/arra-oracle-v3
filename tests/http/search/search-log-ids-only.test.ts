// The search log keeps ids, not text (#3456): over HTTP, in the default, a named and a private space, a note's words are neither in
// search_log nor on the console, and the question's words are in search_log.query only.
import { afterAll, expect, test } from 'bun:test';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { noteRef } from '@/util/log-text.ts';
import { dbMod, insert } from '@tests/_support/all-spaces-kit.ts';
import '@tests/_support/private-space-kit.ts'; // relic is private

const NOTE = 'quillwort', ASKED = 'saxifrage';
const { useMiddlewareChain, wrapFetchChain } = await import('@/middleware/chain.ts');
const { Elysia } = await import('elysia');
const { default: searchRoutes } = await import('@/routes/search/routes.gen.ts');
const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, start: process.env.ORACLE_LOG_REQUEST_START };
process.env.ORACLE_TENANT_TOKENS = 'relic=relic-token';
process.env.ORACLE_LOG_REQUEST_START = '1';
afterAll(() => {
  for (const [key, value] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_LOG_REQUEST_START', saved.start]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
const app = useMiddlewareChain(new Elysia()).use(searchRoutes);
const server = wrapFetchChain((request) => app.fetch(request));

for (const space of ['default', 'cedar', 'relic']) {
  insert(`marked-${space}`, space, `ψ/memory/marked-${space}.md`, Date.now());
  dbMod.sqlite.prepare('UPDATE oracle_fts SET content = ? WHERE id = ?').run(`${NOTE} beside ${ASKED}`, `marked-${space}`);
}

test.each(['default', 'cedar', 'relic'])('space %s: ids in the row, no text in the row or on the console', async (space) => {
  let answer = '';
  const printed = await consoleOf(async () => {
    const res = await server(new Request(`http://local/api/v1/search?q=${ASKED}&mode=fts`, { headers: {
      'X-Oracle-Tenant': space, 'X-Request-Id': `ask-${space}`, referer: `http://local/search?q=${ASKED}`, ...(space === 'relic' ? { 'X-Oracle-Tenant-Token': 'relic-token' } : {}),
    } }));
    answer = await res.text();
  });
  expect(answer).toContain(NOTE); // the caller still gets the note
  const row = dbMod.sqlite.prepare('SELECT query, results FROM search_log WHERE tenant_id = ? ORDER BY id DESC LIMIT 1').get(space) as { query: string; results: string };
  expect(row.query).toBe(ASKED);
  const logged = JSON.parse(row.results) as Array<Record<string, unknown>>;
  expect(logged.map((r) => r.id)).toEqual([`marked-${space}`]);
  expect(Object.keys(logged[0]!).sort()).toEqual(['id', 'score', 'type']);
  expect(printed).not.toContain(NOTE);
  expect(printed).not.toContain(ASKED);
  expect(printed).toContain(`request=ask-${space} space=${space} mode=fts query=${ASKED.length} chars → 1 results in`);
  expect(printed).toContain(noteRef(`marked-${space}`)); // an id is made of the note's first words: the console has its hash
  expect(printed).not.toContain('marked-');
});
