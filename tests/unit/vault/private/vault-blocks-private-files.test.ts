// A vault repo that holds a private space's files: nothing is copied, removed, committed or pushed, by no command, until the
// owner took them out himself. The answer lists the files for him and says that the git history still holds them.
import { beforeAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { bare, filesIn, git, has, makeRepo, makeVault, privateFiles, pushed, put, SECRET, textAt, vault } from './_kit.ts';

const { pullVault, syncVault } = await import('@/vault/handler.ts');
const { migrate } = await import('@/vault/migrate.ts');
const vaultRoute = (await import('@/routes/vault/sync.ts')).default;
const { Elysia } = await import('elysia');
const HISTORY = 'git history';
const PROJECT = 'github.com/acme/app', home = path.join(vault, PROJECT);
const NEW = 'ψ/memory/learnings/2026-12-03_new.md';
let app: string, theirs: string[], base: string;

beforeAll(() => {
  makeVault();
  app = makeRepo('app');
  put(app, 'ψ/memory/learnings/2026-12-01_open.md', 'open\n');
  theirs = [...privateFiles(app, 'relic'), ...privateFiles(app, 'cove')].filter((file) => !file.startsWith('ψ/tenants/'));
  syncVault({ repoRoot: app });
  for (const file of theirs) put(home, file, textAt(app, file)); // what a sync of an older build copied and pushed
  git(vault, 'add', '-A'); git(vault, 'commit', '-q', '-m', 'an old sync'); git(vault, 'push', '-q');
  put(app, NEW, 'one more\n');
  base = git(bare, 'rev-parse', 'HEAD');
});
const FETCHED = path.join(vault, '.git/FETCH_HEAD');
const state = () => ({ files: filesIn(app, vault), head: git(vault, 'rev-parse', 'HEAD'), remote: git(bare, 'rev-parse', 'HEAD'), staged: git(vault, 'diff', '--cached', '--name-only'), fetched: fs.existsSync(FETCHED) });
const caught = (act: () => unknown) => { try { act(); } catch (error) { return error as Error & { files?: string[] }; } return undefined; };
let before: ReturnType<typeof state>;
beforeEach(() => { if (fs.existsSync(FETCHED)) fs.unlinkSync(FETCHED); before = state(); });

const ways: Array<[string, () => unknown]> = [
  ['sync', () => syncVault({ repoRoot: app })], ['sync --dry-run', () => syncVault({ repoRoot: app, dryRun: true })],
  ['pull', () => pullVault({ repoRoot: app })],
  ['migrate', () => migrate({ dryRun: false })], ['migrate --dry-run', () => migrate({ dryRun: true })], ['migrate --symlink', () => migrate({ dryRun: false, symlink: true })],
];
test.each(ways)('%s: blocked, no file and no commit changes, the files are named', (_way, act) => {
  const error = caught(act);
  expect(error?.message).toContain('4 file(s) of a private space');
  expect(error?.message).toContain(HISTORY);
  expect(error?.message).not.toMatch(SECRET); // the message goes into answers and logs; the list is for the owner's terminal
  expect(error?.files?.sort()).toEqual(theirs.map((file) => `${PROJECT}/${file}`).sort());
  expect(state()).toEqual(before);
});

test.each(['sync', 'pull', 'migrate'])('oracle-vault %s: exit 1, the list and the sentence', (command) => {
  const done = Bun.spawnSync([process.execPath, 'src/vault/cli.ts', command], { cwd: path.resolve(import.meta.dir, '../../../..'), env: { ...process.env, ORACLE_REPO_ROOT: app } });
  const said = done.stderr.toString();
  expect(done.exitCode).toBe(1);
  for (const file of theirs) expect(said).toContain(`${PROJECT}/${file}`);
  expect(said).toContain(HISTORY);
  expect(state()).toEqual(before);
});

test('POST /api/vault/sync: 409 with the number, no name of a private note', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'made-up-master'; // a sync is an admin's
  const response = await new Elysia().use(vaultRoute).handle(new Request('http://local/api/vault/sync', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer made-up-master' }, body: '{}' }));
  delete process.env.ORACLE_MCP_HTTP_TOKEN;
  const text = await response.text();
  expect(response.status).toBe(409);
  expect(text).toContain('4 file(s) of a private space');
  expect(text).not.toMatch(SECRET);
  expect(state()).toEqual(before);
});

test('a list that names private notes, pushed by an older build, is not removed by a sync: it stays as it is', () => {
  const list = 'ψ/memory/tier-overrides.json', at = theirs.map((file) => path.join(home, file));
  const texts = at.map((file) => fs.readFileSync(file, 'utf-8'));
  put(home, list, `{"${theirs[0]}":"core"}`);
  git(vault, 'add', '-A'); git(vault, 'commit', '-q', '-m', 'old list'); git(vault, 'push', '-q');
  for (const file of at) fs.unlinkSync(file); // out of the way for this test, by hand
  const result = syncVault({ repoRoot: app });
  expect(result).toMatchObject({ dryRun: false, deleted: 0, kept: 1 });
  expect(has(home, list)).toBe(true);
  expect(git(vault, 'ls-files', '--', path.join(home, list)).trim()).not.toBe('');
  at.forEach((file, i) => fs.writeFileSync(file, texts[i]!));
  git(vault, 'add', '-A'); git(vault, 'commit', '-q', '-m', 'back'); git(vault, 'push', '-q');
});

test('when the owner took the files out, the sync goes on, and says that the history still holds them', () => {
  for (const file of theirs) fs.unlinkSync(path.join(home, file));
  const result = syncVault({ repoRoot: app });
  expect(result).toMatchObject({ dryRun: false, takenOut: 4, notice: expect.stringContaining(HISTORY) });
  expect(git(bare, 'ls-tree', '-r', '--name-only', 'HEAD')).not.toMatch(SECRET);
  expect(pushed()).toMatch(SECRET); // it does: the sentence is true
  for (const file of theirs) expect(has(app, file)).toBe(true);
  expect(base).not.toBe(git(bare, 'rev-parse', 'HEAD'));
});
