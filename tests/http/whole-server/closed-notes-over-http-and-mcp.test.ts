// What may be a private space's text and lies in the shared folder or in a row of another space is closed (closed-notes.ts). Asked
// from outside, on the whole server: every GET route that shows notes, and the MCP tools. `zircon` is the private word; `harbour`
// is default's own and proves that each door answers at all.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { BY_FILE, BY_ID, LISTS, OF_TRACE } from '@tests/_support/closed-notes-doors.ts';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const realFetch = globalThis.fetch, sent: string[] = [];
globalThis.fetch = (async (input: any) => { sent.push(String(input?.url ?? input)); throw new Error('no request leaves this test'); }) as unknown as typeof fetch;
afterAll(() => { globalThis.fetch = realFetch; });

const master = secret('master'), token = secret('vault');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master, ORACLE_PRIVATE_SPACES: 'vault-a', ORACLE_TENANT_TOKENS: `vault-a=${token}`, GHQ_ROOT: tempDir('closed-ghq-'), ORACLE_DATA_DIR: tempDir('closed-data-') }); // apart: a file inside the data dir is refused before anybody asks whose it is
server.addSpaceRow('vault-a'); server.addSpaceRow('library');
const { sqlite } = server.dbMod, repo = path.join(server.scratch, 'repo'), dir = 'ψ/memory/learnings';
const NOTE = 'learning_2026-12-03_moss', EDITED = `${dir}/2026-12-03_moss.md`, DIST = 'learning_2026-12-02_dist', OPEN = 'learning_2026-12-01_boat';
const words = (word: string) => Array.from({ length: 6 }, (_, i) => `Line ${i} about the ${word} lantern, made up and long enough to be known again.`).join('\n');
const FOUND = ['t-found-default', 't-found-library'], CLOSED = [`${NOTE}_0`, `${NOTE}_7`, DIST], HANDOFF = 'ψ/inbox/handoff/2026-12-02_10-00_lantern.md', FILES = [EDITED, `${dir}/2026-12-02_dist.md`, `${dir}/renamed.md`, HANDOFF];

function add(id: string, file: string, by: string, space: string, text: string, onDisk = true): void {
  const now = Date.now();
  sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by, tier) VALUES (?1, ?2, 'learning', ?3, '[\"lantern\"]', ?4, ?4, ?4, ?5, 'learning')").run(id, space, file, now, by);
  sqlite.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, 'lantern')").run(id, text);
  if (onDisk) fs.writeFileSync(path.join(repo, file), text);
}
beforeAll(() => {
  add(NOTE, EDITED, 'oracle_learn', 'vault-a', words('mossgate'));
  fs.writeFileSync(path.join(repo, EDITED), words('zircon')); // written anew by hand
  add(`${NOTE}_0`, EDITED, 'indexer', 'default', words('zircon'), false); // an old index run read it
  add(`${NOTE}_7`, `github.com/acme/app/${EDITED}`, 'indexer', 'library', `an earlier zircon state of it\n${words('zircon two')}`, false);
  add(DIST, FILES[1]!, 'oracle_learn', 'default', words('zircon three'));
  for (const space of ['vault-a', 'library']) server.dbMod.db.insert(server.dbMod.traceLog).values({ traceId: `t-${space}`, tenantId: space, query: 'q', distilledToId: DIST, createdAt: 1, updatedAt: 1 }).run();
  add('learning_2026-12-04_fern', `${dir}/2026-12-04_fern.md`, 'oracle_learn', 'vault-a', words('zircon four'), false);
  fs.writeFileSync(path.join(repo, FILES[2]!), words('zircon four')); // the same note under a new name
  add(OPEN, `${dir}/2026-12-01_boat.md`, 'oracle_learn', 'default', words('harbour'));
  fs.mkdirSync(path.join(repo, path.dirname(HANDOFF)), { recursive: true });
  fs.writeFileSync(path.join(repo, HANDOFF), words('zircon')); // from before the list, and no name in it
  // From before the rule as well: what a search saved as a trace, what an agent put into one, what a search returned, and what was learned.
  const names = JSON.stringify([...FILES, `${dir}/2026-12-01_boat.md`]), entry = (id: string, file: string, says: string) => ({ id, path: file, type: 'learning', matchReason: `search hit (learning): ${id}`, title: says, snippet: `${says}, the first words of it` });
  const finds = JSON.stringify([...CLOSED.map((id) => entry(id, EDITED, 'the zircon lantern')), ...FILES.map((file) => entry('a page', file, 'the zircon lantern')), entry(OPEN, `${dir}/2026-12-01_boat.md`, 'the harbour lantern')]);
  for (const space of ['default', 'library']) server.dbMod.db.insert(server.dbMod.traceLog).values({ traceId: `t-found-${space}`, tenantId: space, query: 'q', foundFiles: finds, foundLearnings: names, foundRetrospectives: names, foundResonance: names, createdAt: 1, updatedAt: 1 }).run();
  const results = JSON.stringify([...CLOSED, OPEN].map((id) => ({ id, type: 'learning', score: 1 }))), { db, searchLog, learnLog } = server.dbMod;
  for (const tenantId of ['default', 'library']) {
    db.insert(searchLog).values({ query: 'lantern', tenantId, resultsCount: 4, createdAt: Date.now(), results }).run();
    for (const documentId of [DIST, OPEN]) db.insert(learnLog).values({ documentId, tenantId, patternPreview: documentId === DIST ? 'the zircon lantern' : 'the harbour lantern', source: 'made up', concepts: '[]', createdAt: Date.now() }).run();
  }
});

const e = encodeURIComponent;
const WHO: Array<[string, Record<string, string>]> = [['nobody', {}], ['default', asSpace('default')], ['everybody', asSpace('*')], ['library', asSpace('library')]];
const get = (url: string, headers: Record<string, string>) => Promise.race([server.ask('GET', url.replace(/^\/api\//, '/api/v1/'), headers), Bun.sleep(5000).then(() => ({ status: 0, text: 'a stream' }))]);
const TEXT = /zircon (lantern|two|three|four|state)|the zircon/;

for (const [who, headers] of WHO) test(`${who}: no route shows a word, an id or a file of it`, async () => {
  const shown: string[] = [], answered: string[] = [];
  const look = async (url: string, mayRepeat: string[] = []) => {
    const { text, status } = await get(url, headers);
    if (status === 200 && text.length > 2) answered.push(url);
    const named = [...CLOSED, ...FILES].filter((name) => !mayRepeat.includes(name) && text.includes(name));
    if (TEXT.test(text) || named.length) shown.push(`${url} ${status}: ${TEXT.exec(text)?.[0] ?? ''} ${named.join(' ')}`);
  };
  for (const url of LISTS) await look(url.replace('WORD', 'zircon'));
  for (const id of CLOSED) for (const url of BY_ID) await look(url.replace('ID', e(id)), [id, ...FILES]);
  for (const url of OF_TRACE) for (const trace of ['t-library', ...FOUND]) await look(url.replace('ID', trace), trace === 't-library' ? [DIST] : []); // its own note: whose, nobody knows
  for (const file of FILES) for (const url of BY_FILE) await look(url.replace('FILE', e(file)), [file]);
  const chain = await server.ask('POST', '/api/v1/search/chain', headers, { query: 'zircon', q: 'zircon' });
  if (TEXT.test(chain.text) || CLOSED.some((id) => chain.text.includes(id))) shown.push(`search/chain: ${chain.text.slice(0, 200)}`);
  expect(shown).toEqual([]);
  expect(answered.length, answered.join(' ')).toBeGreaterThan(who === 'everybody' ? 5 : 20); // a redirect or a refusal proves nothing; all spaces are answered by few routes
}, 60_000);

test('the doors do answer: default finds and reads its own note, and the private space its own', async () => {
  for (const url of ['/api/search?q=harbour&mode=fts', '/api/list?limit=100', `/api/doc/${OPEN}`, `/api/read?id=${OPEN}`, `/api/file?path=${e(`${dir}/2026-12-01_boat.md`)}`, '/api/tiers/learning/docs']) expect([url, (await get(url, asSpace('default'))).text]).toEqual([url, expect.stringMatching(/harbour|2026-12-01_boat/)]);
  expect((await get('/api/search?q=zircon&mode=fts', asSpace('vault-a', token))).text).toContain('learning_2026-12-04_fern');
  expect((await get('/api/search?q=mossgate&mode=fts', asSpace('vault-a', token))).text).toContain(NOTE);
});

test('nor the number of them, nor an id a vector store answered with; what was logged about an open note is there', async () => {
  for (const [who, headers] of WHO) expect([who, JSON.parse((await get('/api/search?q=zircon&mode=fts', headers)).text).total]).toEqual([who, 0]);
  const { allowedDocIds, otherTenantIds } = await import('@/search/filters-sql.ts'), { parseSearchFilters } = await import('@/search/filters.ts');
  const parsed = parseSearchFilters({}), ids = [...CLOSED, OPEN];
  for (const space of ['default', 'library', undefined]) expect([space, [...allowedDocIds(sqlite, ids, space, (parsed as { filters: never }).filters)]]).toEqual([space, space === 'library' ? [] : [OPEN]]);
  expect([...otherTenantIds(sqlite, ids, 'default')].sort()).toEqual([...CLOSED].sort());
  for (const url of ['/api/logs', '/api/dashboard/activity']) expect((await get(url, asSpace('default'))).text).toContain(OPEN);
});

async function rpc(headers: Record<string, string>, message: Record<string, unknown>, session?: string) {
  const res = await server.ask('POST', '/mcp', { ...bearer(master), accept: 'application/json, text/event-stream', ...headers, ...(session ? { 'mcp-session-id': session, 'mcp-protocol-version': '2025-03-26' } : {}) }, { jsonrpc: '2.0', ...message });
  const data = res.text.split('\n').filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).at(-1) ?? res.text;
  return { session: res.headers.get('mcp-session-id')!, text: data };
}
const CALLS: Array<[string, Record<string, unknown>]> = [
  ['oracle_search', { query: 'WORD', mode: 'fts' }], ['oracle_search', { query: 'WORD' }], ['oracle_list', { limit: 50 }], ['oracle_reflect', {}], ['oracle_stats', {}], ['oracle_concepts', {}], ['oracle_recap', {}], ['oracle_verify', {}], ['oracle_trace_list', {}], ...FOUND.map((traceId): [string, Record<string, unknown>] => ['oracle_trace_get', { traceId, includeChain: true }]), ['oracle_trace_chain', { traceId: 't-found-default' }],
  ...CLOSED.map((id): [string, Record<string, unknown>] => ['oracle_read', { id }]), ...FILES.map((file): [string, Record<string, unknown>] => ['oracle_read', { file }]),
];
for (const [who, headers] of WHO.slice(1)) test(`${who}, over MCP: no tool shows a word of it`, async () => {
  const { session } = await rpc(headers, { id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  await rpc(headers, { method: 'notifications/initialized' }, session);
  const call = async (name: string, args: Record<string, unknown>) => (await rpc(headers, { id: 2, method: 'tools/call', params: { name, arguments: args } }, session)).text;
  const shown: string[] = [];
  for (const [name, args] of CALLS) {
    const text = await call(name, 'query' in args ? { ...args, query: 'zircon' } : args);
    if (TEXT.test(text) || CLOSED.some((id) => args.id !== id && text.includes(id))) shown.push(`${name} ${JSON.stringify(args)}: ${text.slice(0, 200)}`);
  }
  expect(shown).toEqual([]);
  if (who === 'default') { expect(await call('oracle_trace_get', { traceId: 't-found-default' })).toContain('the harbour lantern'); expect(await call('oracle_search', { query: 'harbour', mode: 'fts' })).toContain(OPEN); expect(await call('oracle_read', { id: OPEN })).toContain('harbour'); }
}, 60_000);

test('nothing of this was sent anywhere', () => expect(sent.filter((url) => /zircon|:47778/.test(url))).toEqual([]));
