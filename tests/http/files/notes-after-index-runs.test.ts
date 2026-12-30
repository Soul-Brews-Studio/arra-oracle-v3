// Three spaces learn notes, over POST /learn and over MCP (that file says `ingested_by`, which an index run copies into its row): the open two
// into the shared folder, the private one into its own. Then the owner indexes default and relic, in both orders, twice each. After every run
// each space reads, edits, deletes and restores its own notes, and those of the private space stay shut to the others. A run for relic leaves
// no row on a note of the open spaces; the rows older versions left there are sown, and the same is asked over them.
import { Database } from 'bun:sqlite';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { acme, admin, beforeTheServer, code, dbFile, master, put, relic, rows, SETTINGS, sow, text } from '@tests/_support/file-owner-kit.ts';

const SPACES = { default: {}, acme, relic } as Record<string, Record<string, string>>;
const L = 'ψ/memory/learnings', HAND = `${L}/by-hand.md`, CHOSEN = `${L}/chosen-note.md`, PARKED = `${L}/2026-12-01_parked.md`;
interface Note { space: string; id: string; file: string; says: string; /** A run for its space, or for default, read it: that row still proves the note when its words are edited. */ read?: boolean }
const notes: Note[] = [];
let server: StartedServer;
const send = (path: string, method: string, headers: Record<string, string>, body?: unknown) =>
  fetch(`${server.baseUrl}${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
const ask = async (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) => {
  const res = await send(`/api/v1/${path}`, method, headers, body);
  return { status: res.status, text: await res.text() };
};
/** One oracle_learn call as an MCP client makes it: initialize, initialized, tools/call. */
async function learnOverMcp(space: Record<string, string>, pattern: string): Promise<string> {
  const headers = { accept: 'application/json, text/event-stream', ...master, ...space };
  const init = await send('/mcp', 'POST', headers, { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'zz', version: '1' } } });
  await init.text();
  const session = init.headers.get('mcp-session-id'), all = { ...headers, ...(session ? { 'mcp-session-id': session } : {}) };
  await (await send('/mcp', 'POST', all, { jsonrpc: '2.0', method: 'notifications/initialized' })).text();
  return (await send('/mcp', 'POST', all, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'oracle_learn', arguments: { pattern } } })).text();
}
async function everyoneLearns(round: string, spaces = Object.keys(SPACES), what = 'secret of') {
  for (const space of spaces) for (const how of ['rest', 'mcp']) {
    const says = `${what} ${space} ${how} ${round}`, headers = SPACES[space]!;
    if (how === 'mcp') await learnOverMcp(headers, says);
    else expect((await ask('POST', 'learn', headers, { pattern: says })).status).toBe(200);
    const [row] = rows<{ id: string; file: string }>('SELECT id, source_file AS file FROM oracle_documents WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 1', space);
    expect(text(row!.file)).toContain(says);
    expect(text(row!.file).includes('ingested_by: oracle_learn')).toBe(how === 'mcp');
    notes.push({ space, ...row!, says });
  }
}
beforeAll(async () => {
  put(HAND, '---\nid: an-id-of-its-own\ntype: learning\n---\n# By hand\n\nnote of nobody else\n');
  // a learned note with an id its space chose: an index run for relic finds that very row and writes its fingerprint (index_hash) on it
  put(CHOSEN, '---\nid: chosen-note\ntype: learning\ningested_by: oracle_learn\n---\n# Chosen\n\nsecret of relic chosen\n');
  // and a note relic learned there before it had a folder of its own, at a path where a row of default was parked before
  put(PARKED, '---\ntype: learning\n---\n# Parked\n\nsecret of relic parked\n');
  await beforeTheServer((sqlite) => sow(sqlite, [{ id: 'relic:chosen-note', space: 'relic', by: 'oracle_learn', file: CHOSEN },
    { id: 'learning_2026-12-01_bait', by: 'oracle_learn', file: PARKED }, { id: 'learning_2026-12-01_parked', space: 'relic', by: 'oracle_learn', file: PARKED, body: 'secret of relic parked' }]));
  notes.push({ space: 'relic', id: 'relic:chosen-note', file: CHOSEN, says: 'secret of relic chosen' }, { space: 'relic', id: 'learning_2026-12-01_parked', file: PARKED, says: 'secret of relic parked' });
  server = await startServer({ timeoutMs: 45_000, env: { ...SETTINGS, GHQ_ROOT: `${code}-ghq` } });
}, 60_000);
afterAll(async () => { await server?.stop(); });

async function everyoneKeepsTheirs() {
  for (const { space, id, file, says, read } of notes) {
    const headers = SPACES[space]!, q = encodeURIComponent(file);
    for (const path of [`read?id=${id}`, `read?file=${q}`, `file?path=${q}`]) expect([says, path, (await ask('GET', path, headers)).text.includes(says)]).toEqual([says, path, true]);
    expect([says, (await ask('PUT', `learn/${id}`, headers, { ...(read || space === 'relic' ? { pattern: says } : {}), tier: 'learning' })).status]).toEqual([says, 200]);
    for (const tier of ['archive', 'learning']) {
      const moved = await ask('POST', 'tiers/move', headers, { source_file: file, tier });
      expect([says, tier, moved.status, text(file).includes(`tier: ${tier}`)]).toEqual([says, tier, 200, true]);
    }
  }
}
async function relicStaysShut() {
  for (const { file, says } of notes.filter((note) => note.space === 'relic')) {
    const q = encodeURIComponent(file), before = text(file), ids = rows<{ id: string }>('SELECT id FROM oracle_documents WHERE source_file = ?', file).map((row) => encodeURIComponent(row.id));
    for (const headers of [{}, acme, master, admin, { ...master, 'x-oracle-tenant': '*' }]) {
      for (const path of [`read?file=${q}`, `file?path=${q}`, ...ids.map((id) => `read?id=${id}`)]) expect([path, (await ask('GET', path, headers)).text.includes(says)]).toEqual([path, false]);
      expect((await ask('POST', 'tiers/move', headers, { source_file: file, tier: 'archive' })).status).toBeGreaterThanOrEqual(400);
      for (const id of ids) expect((await ask('PUT', `learn/${id}`, headers, { tier: 'archive' })).status).toBeGreaterThanOrEqual(400);
    }
    expect(text(file)).toBe(before);
  }
}
function inDb(work: (db: Database) => void): void {
  const db = new Database(dbFile);
  try { db.exec('PRAGMA busy_timeout = 5000'); work(db); } finally { db.close(); }
}
/** A row on the very path relic's new note has: nobody can point one there any more, and one that is there all the same opens nothing. */
async function pointedAtRelics(round: string) {
  for (const [i, { file }] of notes.filter((note) => note.space === 'relic' && note.says.endsWith(round)).entries()) {
    expect(file).toMatch(/^ψ\/tenants\/relic\/memory\/learnings\/\d{4}-\d\d-\d\d_[0-9a-f]{8}\.md$/); // chance made the name: no path to wait at
    const id = `zz${i}-${round.replace(' ', '-')}`;
    expect((await ask('POST', 'learn', {}, { pattern: `bait ${id}`, id })).status).toBe(200);
    expect([file, (await ask('PUT', `learn/${id}`, {}, { sourceFile: file })).status]).toEqual([file, 400]);
    inDb((db) => db.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(file, id));
  }
}
/** What runs for relic of older versions left on the notes of the open spaces: the indexer's row, and one that says "learned" as the note does. */
const olderRunsOfRelic = (on: Note[]) => inDb((db) => {
  for (const { id, file, says } of on) {
    db.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by, index_hash, tier) VALUES (?, 'relic', 'learning', ?, '[]', 1000, 1000, 1000, ?, 'sha256:made-up', 'learning')").run(`relic:${id}`, file, says.includes('mcp') ? 'oracle_learn' : 'indexer');
    db.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(`relic:${id}`, says);
  }
});
// New words before any such run: edited-note-under-an-old-private-row.test.ts.
async function indexFor(space: string) {
  expect((await ask('POST', 'indexer/reindex', { ...master, ...SPACES[space] }, { wait: true })).status).toBe(200);
  for (const note of notes) if (note.space === space || (space === 'default' && note.space !== 'relic')) note.read = true;
}
const spacesOn = (file: string) => rows<{ space: string }>('SELECT DISTINCT tenant_id AS space FROM oracle_documents WHERE source_file = ? ORDER BY tenant_id', file).map((row) => row.space);

for (const order of [['default', 'default', 'relic', 'relic'], ['relic', 'relic', 'default', 'default'], ['default', 'relic', 'default', 'relic']]) {
  test(`fresh notes, then index runs for ${order.join(', ')}`, async () => {
    const round = `round ${notes.length}`;
    await everyoneLearns(round); await pointedAtRelics(round);
    await everyoneKeepsTheirs(); await relicStaysShut();
    for (const space of order) {
      await indexFor(space);
      await everyoneKeepsTheirs(); await relicStaysShut();
    }
    for (const { space, file, says } of notes.filter((note) => note.says.endsWith(round) && note.space !== 'relic')) {
      expect([says, spacesOn(file)]).toEqual([says, [space]]); // the runs for relic left no row on it
    }
  }, 90_000);
}

test('rows that older runs for the private space left on notes of the open ones take nothing from them', async () => {
  const round = `round ${notes.length}`;
  await everyoneLearns(round); await indexFor('default'); await indexFor('acme');
  const theirs = notes.filter((note) => note.says.endsWith(round) && note.space !== 'relic');
  olderRunsOfRelic(theirs);
  await everyoneKeepsTheirs(); await relicStaysShut();
  for (const space of ['relic', 'default']) { await indexFor(space); await everyoneKeepsTheirs(); await relicStaysShut(); }
  for (const { space, file, says } of theirs) expect([says, spacesOn(file)]).toEqual([says, expect.arrayContaining([space, 'relic'])]); // the old rows are there still
}, 90_000);

test('old notes of the private space in the shared folder: a fingerprint on the learned row, and no other space on the file but by a parked row', async () => {
  expect(rows("SELECT index_hash IS NOT NULL AS hashed FROM oracle_documents WHERE id = 'relic:chosen-note'")).toEqual([{ hashed: 1 }]);
  expect([spacesOn(CHOSEN), spacesOn(PARKED)]).toEqual([['relic'], ['default', 'relic']]);
  expect((await ask('GET', `read?file=${encodeURIComponent(HAND)}`)).text).toContain('note of nobody else');
  expect((await ask('POST', 'tiers/move', {}, { source_file: HAND, tier: 'archive' })).status).toBe(200);
});

test('each space deletes its own learned notes at the end, and no other can', async () => {
  for (const { space, id, says } of notes) {
    for (const other of Object.keys(SPACES).filter((name) => name !== space)) expect([says, other, (await ask('DELETE', `learn/${id}`, SPACES[other])).status]).toEqual([says, other, 404]);
    expect([says, (await ask('DELETE', `learn/${id}`, SPACES[space])).status]).toEqual([says, 200]);
  }
  await relicStaysShut();
});
