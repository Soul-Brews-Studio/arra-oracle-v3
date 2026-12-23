// What a program on this machine gets without a token, on a started server that has a master token: join, share, sync, retire, hub invite and discover with
// a machine it names. Compared before and after: every file of the data dir and of the connected vault, every row of the database, and what the machine it
// names was asked. The same six with the token change what is said here, so the comparison sees each of them. With arra.json in the data dir, and without.
import { Database } from 'bun:sqlite';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { sowHub, vault } from '@tests/_support/arra-writes-kit.ts';
import { beforeTheServer, data, master, root, SETTINGS, sow } from '@tests/_support/file-owner-kit.ts';
import { startServer, type StartedServer } from '@tests/_support/started-server.ts';

const NOTE = 'zz text of a note in the default space', heard: string[] = [];
/** The machine the caller names: it answers as a hub does and notes what it was sent. */
const outside = Bun.serve({ port: 0, fetch: async (request) => {
  const path = new URL(request.url).pathname.replace('/api/v1/federation/', '');
  heard.push(`${request.method} ${path} ${await request.text()}`);
  if (path === 'join') return Response.json({ hub: 'zz-outside', nodeId: 'zz', token: 'zz-node-token', expiresAt: null, grant: '1h' });
  if (path === 'share') return Response.json({ shared: { vault: 'zz', rel: 'zz.md', sha: null, pushed: false, created: true } });
  if (path === 'vault') return Response.json({ name: 'zz-outside', sha: null, files: [{ rel: 'zz.md', content: `# ZZ\n\nzz pulled ${heard.length}\n` }] });
  return Response.json({ hub: 'zz-outside', nodes: 1 });
} });
const url = `http://127.0.0.1:${outside.port}`;

type Changed = { asked: string[]; files: boolean; rows: boolean };
const SIX: Array<[method: string, path: string, body: Record<string, unknown> | undefined, withTheToken: Changed]> = [
  ['POST', 'arra/join', { url, code: 'ZZZZ-ZZZZ-ZZZZ' }, { asked: ['POST join {"code":"ZZZZ-ZZZZ-ZZZZ"}'], files: true, rows: false }],
  ['POST', 'arra/share', { id: 'zz-note', vault: 'hub:zz-outside' }, { asked: [expect.stringMatching(new RegExp(`^POST share .*${NOTE}`))], files: false, rows: false }],
  ['POST', 'arra/sync', { vault: 'hub:zz-outside' }, { asked: ['GET vault '], files: true, rows: true }],
  ['POST', 'arra/retire', { thing: 'zz', successor: 'nothing', why: 'zz' }, { asked: [], files: true, rows: false }],
  ['POST', 'arra/hub/invite', { for: '1h' }, { asked: [], files: true, rows: false }],
  ['GET', `arra/discover?hosts=127.0.0.1&port=${outside.port}`, undefined, { asked: ['GET hub '], files: false, rows: false }],
];

const bare = join(root, 'bare'), BOXES = { 'with arra.json, a vault and a joined hub': data, 'without arra.json': bare };
const servers: Record<string, StartedServer> = {};
beforeAll(async () => {
  await beforeTheServer((sqlite) => sow(sqlite, [{ id: 'zz-note', file: 'ψ/memory/learnings/zz.md', by: 'indexer', body: NOTE }]));
  fs.cpSync(data, bare, { recursive: true });
  sowHub();
  fs.writeFileSync(join(data, 'hubs.json'), JSON.stringify([{ name: 'zz-outside', url, nodeId: 'zz', token: 'zz-node-token', joinedAt: '2026-01-01T00:00:00Z', expiresAt: null }]));
  const bin = join(root, 'bin'); // discover asks the machine that is named; this names nobody, should it ask for the tailnet's
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(join(bin, 'tailscale'), '#!/bin/sh\necho "{}"\n', { mode: 0o755 });
  for (const dir of Object.values(BOXES)) servers[dir] = await startServer({ env: { ...SETTINGS, ORACLE_DATA_DIR: dir, ORACLE_DB_PATH: join(dir, 'oracle.db'), NODE_ENV: '', PATH: `${bin}:${process.env.PATH}` }, timeoutMs: 45_000 });
}, 100_000);
afterAll(async () => { for (const server of Object.values(servers)) await server.stop(); outside.stop(true); });

const ask = async (dir: string, method: string, path: string, body: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(`${servers[dir]!.baseUrl}/api/v1/${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: res.status, text: await res.text() };
};
/** Each file by its bytes, but for the database, whose rows are read instead. */
const files = (dir: string) => [dir, ...(dir === data ? [vault] : [])].flatMap((top) => fs.readdirSync(top, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && !entry.name.startsWith('oracle.db'))
  .map((entry) => join(entry.parentPath, entry.name)).sort().map((file) => `${file} ${Bun.hash(fs.readFileSync(file))}`));
function tables(dir: string): Record<string, string> {
  const db = new Database(join(dir, 'oracle.db'), { readonly: true });
  try {
    const names = db.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all();
    return Object.fromEntries(names.map(({ name }) => [name, String(Bun.hash(JSON.stringify(db.query(`SELECT * FROM "${name}"`).all())))]));
  } finally { db.close(); }
}

for (const [box, dir] of Object.entries(BOXES)) {
  test(`a data dir ${box}: without a token none of the six writes, sends or asks anything, and each says what to send`, async () => {
    const before = [files(dir), tables(dir)];
    expect([before[0]!.length > 0 || dir === bare, Object.keys(before[1]!).length > 10, fs.existsSync(join(dir, 'arra.json'))]).toEqual([true, true, dir === data]);
    for (const [method, path, body] of SIX) {
      heard.length = 0;
      const { status, text } = await ask(dir, method, path, body);
      expect([path, status, text.includes('ORACLE_MCP_HTTP_TOKEN'), heard]).toEqual([path, 401, true, []]);
      expect([path, files(dir), tables(dir)]).toEqual([path, ...before]);
    }
  }, 30_000);

  test(`a data dir ${box}: with the token each of them does its work`, async () => {
    for (const [method, path, body, withArraJson] of SIX) {
      const noHub = dir === bare && path === 'arra/hub/invite'; // without arra.json it has no name to invite to
      const changes = noHub ? { asked: [], files: false, rows: false } : withArraJson;
      heard.length = 0;
      const before = [files(dir), tables(dir)].map((all) => JSON.stringify(all));
      expect([path, (await ask(dir, method, path, body, master)).status]).toEqual([path, noHub ? 400 : 200]);
      const [filesNow, rowsNow] = [files(dir), tables(dir)].map((all) => JSON.stringify(all));
      expect([path, { asked: heard, files: filesNow !== before[0], rows: rowsNow !== before[1] }]).toEqual([path, changes]);
    }
  }, 30_000);
}
