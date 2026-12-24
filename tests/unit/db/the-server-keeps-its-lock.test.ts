// A program that has the database open keeps a lock on it, and that is how another one sees it: `notes move-private-files` refuses beside a server, and SQLite leaves the log (`-wal`)
// alone while somebody has the file. A process loses every lock it has on a file when it opens and closes that file by itself, and `realpath`, a copy and a read do that. So whatever
// a server is asked for, and whatever it does with its notes: another process still finds the database in use.
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { Elysia } from 'elysia';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, dbPath, longText, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { headersOf, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { routesOf, toolContext } from '@tests/_support/note-writers-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { openAlone } from '@/cli/notes/hold-db.ts';
import { movePrivateFiles } from '@/cli/notes/move-private.ts';
import { planMove } from '@/cli/notes/private-files.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { VAULT_COPIES } from '@/indexer/row-source.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { detectProject } from '@/server/project-detect.ts';
import { handleRead } from '@/tools/read.ts';

const folders = await Promise.all([import('@/routes/indexer/routes.gen.ts'), import('@/routes/vector/routes.gen.ts'), import('@/routes/tiers/routes.gen.ts')]);
/** The routes that take a folder or a file; the kit has only those of the notes. */
const runs = routesOf(new Elysia().use(folders.map((folder) => folder.default) as never) as never);
/** A request that no route has shows nothing. */
const reached = async (route: string, body: object, headers = {}) => expect([route, (await runs('POST', route, body, headers)).status === 404]).toEqual([route, false]);

/** Does another process find each of these databases in use? It asks as `openAlone` does, without the wait, and ends without a close: a close would clean up after a server it does not see. */
function others(...files: string[]): string[] {
  const code = `const { Database } = require('bun:sqlite'), said = process.argv.slice(1).map((file) => { const db = new Database(file); try { db.run('PRAGMA locking_mode = EXCLUSIVE'); db.run('BEGIN EXCLUSIVE'); return 'nobody has it'; } catch (error) { return /locked/.test(error.message) ? 'in use' : error.message; } });
    require('node:fs').writeSync(1, said.join('\\n')); process.kill(process.pid, 'SIGKILL');`;
  const { stdout, stderr } = Bun.spawnSync([process.execPath, '-e', code, ...files], { env: { ...process.env, NODE_ENV: 'test' } });
  return `${stdout}${stderr}`.trim().split('\n');
}

// As on a server: the database lies in the folder the notes are in.
const near = path.join(repoRoot, 'oracle.db'), link = path.join(repoRoot, 'ψ/memory/learnings/2026-12-01_link.md');
let server: Database;
const touch = () => { for (const db of [dbMod.sqlite, server]) db.query('SELECT count(*) FROM sqlite_master').get(); };
beforeAll(() => { server = new Database(near); server.exec('PRAGMA journal_mode = WAL'); server.exec('CREATE TABLE notes (text TEXT)'); });
beforeEach(clear);
afterAll(() => { server.close(); });

const NAMES = ['oracle.db', 'oracle.db-shm', 'oracle.db-wal', './oracle.db', 'ORACLE.DB', 'oracle.db-\u017fhm', near, `${near}-shm`, 'ψ/memory/learnings/2026-12-01_link.md'];
const enc = encodeURIComponent, DOORS: Record<string, (name: string) => Promise<unknown>> = {
  'GET /api/file': (name) => call('GET', `/api/file?path=${enc(name)}`),
  'GET /api/file, with a project that leads there': (name) => call('GET', `/api/file?path=.&project=${enc(path.relative(path.join(repoRoot, '..', 'ghq'), path.resolve(repoRoot, name)))}`),
  'GET /api/read': (name) => call('GET', `/api/read?file=${enc(name)}`),
  'oracle_read': (name) => runWithTenant(undefined, () => handleRead(toolContext(), { file: name } as never)),
  'POST /api/learn, as the file of a note': (name) => call('POST', '/api/learn', { pattern: 'a note with a file of its own', sourceFile: name }),
  'POST /api/doc, as the source of a row': (name) => call('POST', '/api/doc', { type: 'learning', content: 'a row with a source of its own', source_file: name }),
  'a search from a folder of that name': async (name) => detectProject(path.resolve(repoRoot, name)),
  'POST /api/doc by the owner, as the source of a row': async (name) => {
    const back = setEnv({ ORACLE_MCP_HTTP_TOKEN: 'a-master-token' }), id = `row-of-${NAMES.indexOf(name)}`;
    try { await call('POST', '/api/doc', { id, type: 'learning', content: 'a row with a source of its own', source_file: name }, { authorization: 'Bearer a-master-token' }); } finally { back(); }
  },
  'POST /api/indexer/scan, as the folder to look through': (name) => reached('/api/indexer/scan', { sourcePath: path.resolve(repoRoot, name) }),
  'POST /api/indexer/reindex, as the root of a run': (name) => reached('/api/indexer/reindex', { repoRoot: path.resolve(repoRoot, name) }),
  'POST /api/indexer/reindex, as a retrospective': (name) => reached('/api/indexer/reindex', { scope: 'retro-file', filePath: path.resolve(repoRoot, name) }),
  'POST /api/indexer/reindex, as a retrospective of a named space': (name) => reached('/api/indexer/reindex', { scope: 'retro-file', filePath: path.resolve(repoRoot, name) }, headersOf('cedar')),
  'POST /api/vector/index/start, as the root of a run': (name) => reached('/api/vector/index/start', { repoRoot: path.resolve(repoRoot, name) }),
  'POST /api/tiers/move, as the file of a note': (name) => runs('POST', '/api/tiers/move', { source_file: name, tier: 'core' }),
  'POST /api/traces, as a file that was found': (name) => call('POST', '/api/traces', { query: 'where is it', foundFiles: [{ path: name, type: 'other', matchReason: 'name', confidence: 'high' }], foundLearnings: [name], foundRetrospectives: [name] }),
};
for (const [door, ask] of Object.entries(DOORS)) test(`${door}: whoever names the database does not take its lock away`, async () => {
  touch(); fs.mkdirSync(path.dirname(link), { recursive: true }); fs.symlinkSync(near, link);
  const lost: string[] = [];
  try { for (const name of NAMES) { await ask(name); if (others(near)[0] !== 'in use') { lost.push(name); server.close(); server = new Database(near); touch(); } } expect(lost).toEqual([]); } finally { fs.unlinkSync(link); }
  expect(server.query("INSERT INTO notes VALUES ('still here') RETURNING text").get()).toEqual({ text: 'still here' });
});

const WORK: Record<string, () => unknown> = {
  'the list of what is closed, made and asked': () => { refreshClosed(dbMod.sqlite, repoRoot); closedAmong(dbMod.sqlite, ['x']); },
  'an index run, with its backup of the database': () => runOracleReindex({ repoRoot }),
  'an index run of one space, without a backup': () => reindex('cedar'),
  'a row that names the database as its file': async () => {
    seed({ id: 'learning_of-the-database', sourceFile: 'oracle.db', createdBy: 'indexer' }); oldNote('learning_2026-12-01_alder');
    refreshClosed(dbMod.sqlite, repoRoot); await call('GET', '/api/read?id=learning_of-the-database');
  },
};
for (const [what, work] of Object.entries(WORK)) test(`${what}: the lock stays`, async () => { touch(); await work(); expect(others(dbPath, near)).toEqual(['in use', 'in use']); });

/** What a server does with its notes when one of them is a link to the database. Only somebody with a shell can make one, or a repo that is mirrored here and has it. */
const LINKED: Record<string, () => unknown> = {
  'GET /api/indexer/vaults, which looks through every vault': async () => expect((await runs('GET', '/api/indexer/vaults')).status).toBe(200),
  'the list of what is closed, with a row that names the link': () => {
    seed({ id: 'learning_of-the-link', sourceFile: path.relative(repoRoot, link), createdBy: 'indexer' }); oldNote('learning_2026-12-01_alder'); refreshClosed(dbMod.sqlite, repoRoot);
  },
  'the list of what is closed, with a row whose page may lie in the folder of a project, where it is such a link too': () => {
    const name = 'ψ/inbox/2026-12-01_link.md', page = path.join(VAULT_COPIES, 'github.com/acme/quay', name); fs.mkdirSync(path.dirname(page), { recursive: true }); fs.symlinkSync(near, page);
    seed({ id: 'inbox_of-the-link', sourceFile: name, createdBy: 'indexer', project: 'inbox', content: longText('alder') }); oldNote('learning_2026-12-01_alder', longText('alder'));
    try { refreshClosed(dbMod.sqlite, repoRoot); } finally { fs.unlinkSync(page); }
  },
  'an index run': () => runOracleReindex({ repoRoot }),
};
for (const [what, work] of Object.entries(LINKED)) test(`${what}, and a link to the database among the notes: the lock stays`, async () => {
  touch(); fs.mkdirSync(path.dirname(link), { recursive: true }); fs.symlinkSync(near, link);
  try { await work(); expect(others(near)).toEqual(['in use']); } finally { fs.unlinkSync(link); server.close(); server = new Database(near); touch(); }
});

test('the move is alone from its first step to its last', () => {
  oldNote('learning_2026-12-01_alder');
  const file = path.join(repoRoot, '..', 'alone.db'), steps: string[] = []; dbMod.sqlite.query('VACUUM INTO ?').run(file);
  const sqlite = openAlone(file), look = (step: string) => { steps.push(step); expect([step, ...others(file)]).toEqual([step, 'in use']); };
  try {
    look('before'); refreshClosed(sqlite, repoRoot); look('list');
    expect(movePrivateFiles({ sqlite, dbPath: file, root: repoRoot, plan: planMove(sqlite, { root: repoRoot }), backup: path.join(repoRoot, '..', 'alone-backup'), onStep: look }).moved).toBe(1);
    look('after');
  } finally { sqlite.close(); }
  expect(steps.length).toBeGreaterThan(4);
});
