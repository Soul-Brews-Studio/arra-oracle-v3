// A space learns a note, an index run of an older build left a private space a row on the same file, and the note is edited. What still
// proves the note its writer's: its id in the head of the file, its words, or the hash of a row a run made. Where an edit takes the last of
// them the note is closed, for its own space too, and counted. Nothing is lost. A file of a note learned over REST names its id since this
// build; `older` is one from before it.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { join } from 'node:path';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('edited-note-'), code = join(root, 'code'), data = join(root, 'data'), dbFile = join(data, 'oracle.db'), MASTER = 'made-up-master';
const SETTINGS = {
  HOME: join(root, 'home'), ORACLE_DATA_DIR: data, ORACLE_DB_PATH: dbFile, ORACLE_REPO_ROOT: code, GHQ_ROOT: `${code}-ghq`, ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0',
  ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: '', ARRA_API_KEY: '', ORACLE_TENANT_API_KEYS: '', ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme","relic":"made-up-relic"}', ORACLE_PRIVATE_SPACES: 'relic',
};
type Headers = Record<string, string>;
const master = { authorization: `Bearer ${MASTER}` }, SPACES: Record<string, Headers> = { default: {}, acme: { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'made-up-acme' } };
let server: StartedServer;
beforeAll(async () => {
  for (const dir of [data, join(code, 'ψ/memory/learnings'), `${code}-ghq`]) fs.mkdirSync(dir, { recursive: true });
  server = await startServer({ timeoutMs: 45_000, env: SETTINGS });
}, 60_000);
afterAll(async () => { await server?.stop(); });

const send = (path: string, method: string, headers: Headers, body?: unknown) =>
  fetch(`${server.baseUrl}${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
const ask = async (method: string, path: string, headers: Headers, body?: unknown) => { const res = await send(`/api/v1/${path}`, method, headers, body); return { status: res.status, text: await res.text() }; };
function inDb<T>(work: (db: Database) => T): T {
  const db = new Database(dbFile);
  try { db.exec('PRAGMA busy_timeout = 5000'); return work(db); } finally { db.close(); }
}
const onDisk = (file: string) => fs.readFileSync(join(code, file), 'utf8');
const run = async (space: string) => expect((await ask('POST', 'indexer/reindex', { ...master, ...SPACES[space] }, { wait: true })).status).toBe(200);

async function learnOverMcp(space: Headers, pattern: string): Promise<void> {
  const headers = { accept: 'application/json, text/event-stream', ...master, ...space };
  const init = await send('/mcp', 'POST', headers, { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zz', version: '1' } } });
  await init.text();
  const session = init.headers.get('mcp-session-id'), all = { ...headers, ...(session ? { 'mcp-session-id': session } : {}) };
  await (await send('/mcp', 'POST', all, { jsonrpc: '2.0', method: 'notifications/initialized' })).text();
  await (await send('/mcp', 'POST', all, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'oracle_learn', arguments: { pattern } } })).text();
}
interface Note { space: string; id: string; file: string; says: string }
type How = 'rest' | 'mcp' | 'older';
async function learn(space: string, how: How, says: string): Promise<Note> {
  if (how === 'mcp') await learnOverMcp(SPACES[space]!, says);
  else expect((await ask('POST', 'learn', SPACES[space]!, { pattern: says })).status).toBe(200);
  const row = inDb((db) => db.query('SELECT id, source_file AS file FROM oracle_documents WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 1').get(space)) as { id: string; file: string };
  expect([onDisk(row.file).includes(says), onDisk(row.file).includes(`arra_id: ${row.id}`)]).toEqual([true, true]);
  if (how === 'older') fs.writeFileSync(join(code, row.file), onDisk(row.file).replace(/^arra_id: .*\n/m, ''));
  return { space, says, ...row };
}
/** What a run for relic of an older build left: it walked the shared folder. */
const walked = ({ id, file, says }: Note) => inDb((db) => {
  db.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by, tier) VALUES (?, 'relic', 'learning', ?, '[]', 1000, 1000, 1000, 'indexer', 'learning')").run(`relic:${id}`, file);
  db.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(`relic:${id}`, says);
});
const EDITS: Record<string, (note: Note) => Promise<void>> = {
  'no edit': async () => {},
  PUT: async ({ id, space }) => expect((await ask('PUT', `learn/${id}`, SPACES[space]!, { pattern: 'other words, put' })).status).toBe(200),
  PATCH: async ({ id, space }) => expect((await ask('PATCH', `doc/${id}`, { ...master, ...SPACES[space]! }, { content: 'other words, patched' })).status).toBe(200), // the owner's word (doc-update-owner.test.ts)
  'by hand': async ({ file }) => fs.appendFileSync(join(code, file), '\na line by hand\n'),
};

/** Which edits close the note for its own space. */
const CLOSED: Record<string, string[]> = {
  'default mcp, no run yet': [], 'acme mcp, no run yet': [], 'default rest, no run yet': [], 'acme rest, no run yet': [],
  'default older, no run yet': ['PUT', 'PATCH', 'by hand'], 'acme older, no run yet': ['PUT', 'PATCH', 'by hand'],
  // A run makes a row of its own for the file (default: the path in the id; acme: acme:<id>), which no edit of the learned row touches: it still proves the note.
  'default older, after its own run': [], 'acme older, after its own run': [],
};
const closedSoFar: string[] = [];
for (const [what, closing] of Object.entries(CLOSED)) test(`${what}: closed after ${closing.join(', ') || 'no edit'}`, async () => {
  const [space, how] = what.split(/[ ,]+/) as [string, How], notes = new Map<string, Note>();
  for (const edit of Object.keys(EDITS)) notes.set(edit, await learn(space, how, `the ${edit.replaceAll(' ', '')} lantern of ${what.replace(/\W+/g, ' ')}`));
  if (what.endsWith('own run')) await run(space);
  for (const [edit, note] of notes) { walked(note); await EDITS[edit]!(note); }
  const before = new Map([...notes.values()].map(({ file }) => [file, onDisk(file)]));
  await run('default'); // makes the list of closed notes

  for (const [edit, { id, file, says }] of notes) {
    const mine = SPACES[space]!, q = encodeURIComponent(file), open = !closing.includes(edit);
    for (const path of [`read?id=${id}`, `read?file=${q}`, `file?path=${q}`]) expect([edit, path, (await ask('GET', path, mine)).text.includes(says)]).toEqual([edit, path, open]);
    expect([edit, (await ask('PUT', `learn/${id}`, mine, { concepts: ['lantern'] })).status]).toEqual([edit, open ? 200 : 404]);
    expect([edit, (await ask('DELETE', `learn/${id}`, mine)).status]).toEqual([edit, open ? 200 : 404]);
    if (!open) closedSoFar.push(file);
    const text = onDisk(file).replace(/^arra_superseded_(?:at|reason): .*\n/gm, ''); // DELETE wrote its mark into the head
    expect([edit, text, inDb((db) => db.query('SELECT count(*) AS n FROM oracle_documents WHERE id = ?').get(id))]).toEqual([edit, before.get(file)!, { n: 1 }]); // nothing is lost
  }
  Object.assign(process.env, SETTINGS);
  const { planMove } = await import('@/cli/notes/private-files.ts');
  const left = inDb((db) => planMove(db, { root: code }).left);
  expect(closedSoFar.filter((file) => !left.includes(file))).toEqual([]); // each is counted
}, 90_000);

test("today's run for the private space, before any other: it leaves every note of the others alone, also an older REST note whose words were edited since", async () => {
  const notes: Array<[string, Note]> = [];
  for (const space of ['default', 'acme']) for (const how of ['rest', 'mcp', 'older'] as const) for (const edit of Object.keys(EDITS)) notes.push([`${how} ${edit}`, await learn(space, how, `the ${edit.replaceAll(' ', '')} kettle of ${space} ${how}`)]);
  for (const [what, note] of notes) await EDITS[what.slice(what.indexOf(' ') + 1)]!(note);
  const before = new Map(notes.map(([, { file }]) => [file, onDisk(file)]));
  SPACES.relic = { 'x-oracle-tenant': 'relic', 'x-oracle-tenant-token': 'made-up-relic' };
  const relicRows = () => inDb((db) => db.query("SELECT count(*) AS n FROM oracle_documents WHERE tenant_id = 'relic' AND source_file LIKE 'ψ/memory/%' AND id NOT IN (SELECT 'relic:' || id FROM oracle_documents)").get()) as { n: number }, none = relicRows();
  expect((await ask('POST', 'indexer/reindex', SPACES.relic, { wait: true })).status).toBe(200); // its member, with its token: its own folder and projects only
  expect([relicRows(), ...(await Promise.all(notes.map(async ([, { id, space, says }]) => (await ask('GET', `read?id=${id}`, SPACES[space]!)).text.includes(says))))]).toEqual([none, ...notes.map(() => true)]);
  await run('relic');
  for (const [what, { space, id, file, says }] of notes) {
    expect([space, what, (await ask('GET', `read?id=${id}`, SPACES[space]!)).text.includes(says)]).toEqual([space, what, true]);
    expect([space, what, inDb((db) => db.query("SELECT count(*) AS n FROM oracle_documents WHERE source_file = ? AND tenant_id = 'relic'").get(file)), onDisk(file)]).toEqual([space, what, { n: 0 }, before.get(file)!]);
  }
}, 90_000);
