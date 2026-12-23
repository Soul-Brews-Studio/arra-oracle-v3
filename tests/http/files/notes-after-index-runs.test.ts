// Three spaces learn notes into the shared folder, over POST /learn and over MCP (that file says `ingested_by`, which an index run copies into
// its row). Then the owner indexes default and relic, in both orders, twice each. After every run each space reads, edits, deletes and restores
// its own notes, and those of the private space stay shut to the others.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';
import { acme, admin, beforeTheServer, code, master, put, relic, rows, SETTINGS, sow, text } from '@tests/_support/file-owner-kit.ts';

const SPACES = { default: {}, acme, relic } as Record<string, Record<string, string>>;
const L = 'ψ/memory/learnings', HAND = `${L}/by-hand.md`, CHOSEN = `${L}/chosen-note.md`;
interface Note { space: string; id: string; file: string; says: string }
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
  await beforeTheServer((sqlite) => sow(sqlite, [{ id: 'relic:chosen-note', space: 'relic', by: 'oracle_learn', file: CHOSEN }]));
  notes.push({ space: 'relic', id: 'relic:chosen-note', file: CHOSEN, says: 'secret of relic chosen' });
  server = await startServer({ timeoutMs: 45_000, env: { ...SETTINGS, GHQ_ROOT: `${code}-ghq` } });
}, 60_000);
afterAll(async () => { await server?.stop(); });

async function everyoneKeepsTheirs() {
  for (const { space, id, file, says } of notes) {
    const headers = SPACES[space]!, q = encodeURIComponent(file);
    for (const path of [`read?id=${id}`, `read?file=${q}`, `file?path=${q}`]) expect([says, path, (await ask('GET', path, headers)).text.includes(says)]).toEqual([says, path, true]);
    expect([says, (await ask('PUT', `learn/${id}`, headers, { pattern: says, tier: 'learning' })).status]).toEqual([says, 200]);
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
/** A caller without a token points older learned rows at the paths the private space's next notes will get; no file is there yet. */
async function pointedAhead(round: string) {
  // each way of learning has its own date in the name: UTC over REST, local time over MCP; relic's last two notes are one of each
  const date = (note: Note) => note.file.split('/').pop()!.slice(0, 10), last = notes.slice(-2);
  const tails = ['rest', 'mcp'].map((how, i) => `${date(last[i]!)}_ahead-of-relic-${how}-${round.replace(' ', '-')}`);
  for (const [i, tail] of tails.entries()) for (const id of [`zz${i}_${tail}`]) {
    expect((await ask('POST', 'learn', {}, { pattern: `bait ${id}`, id })).status).toBe(200);
    expect((await ask('PUT', `learn/${id}`, {}, { sourceFile: `${L}/${tail}.md` })).status).toBe(200);
  }
  await everyoneLearns(round, ['relic'], 'ahead of');
  expect(notes.slice(-2).map((note) => note.file).sort()).toEqual(tails.map((tail) => `${L}/${tail}.md`).sort()); // relic's notes did get those paths
}
const spacesOn = (file: string) => rows<{ space: string }>('SELECT DISTINCT tenant_id AS space FROM oracle_documents WHERE source_file = ? ORDER BY tenant_id', file).map((row) => row.space);

for (const order of [['default', 'default', 'relic', 'relic'], ['relic', 'relic', 'default', 'default'], ['default', 'relic', 'default', 'relic']]) {
  test(`fresh notes, then index runs for ${order.join(', ')}`, async () => {
    const round = `round ${notes.length}`;
    await everyoneLearns(round); await pointedAhead(round);
    await everyoneKeepsTheirs(); await relicStaysShut();
    for (const space of order) {
      expect((await ask('POST', 'indexer/reindex', { ...master, ...SPACES[space] }, { wait: true })).status).toBe(200);
      await everyoneKeepsTheirs(); await relicStaysShut();
    }
    for (const { space, file, says } of notes.filter((note) => note.says.endsWith(round) && note.space !== 'relic')) {
      expect([says, spacesOn(file)]).toEqual([says, expect.arrayContaining([space, 'relic'])]); // the runs did put a second space on the file
    }
  }, 90_000);
}

test('the runs wrote what this file is about: a copied name on the private row, a fingerprint on the learned row, two spaces on one file', async () => {
  const mcp = notes.find((note) => note.space === 'default' && note.says.includes('mcp'))!;
  expect(rows("SELECT created_by FROM oracle_documents WHERE tenant_id = 'relic' AND source_file = ?", mcp.file)).toEqual([{ created_by: 'oracle_learn' }]);
  expect(rows("SELECT index_hash IS NOT NULL AS hashed FROM oracle_documents WHERE id = 'relic:chosen-note'")).toEqual([{ hashed: 1 }]);
  expect(spacesOn(CHOSEN)).toEqual(['default', 'relic']);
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
