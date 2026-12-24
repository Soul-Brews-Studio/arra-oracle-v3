// `arra mine` over a folder in which an older build left a private note. Which spaces are private is in the server's environment only: in a shell without it the
// words of that note went into the default space, as a page anybody finds. It asks now, as an index run, the vault tools and the okf export do.
import { beforeEach, expect, test } from 'bun:test';
import path from 'node:path';
import { clear, dbMod, dbPath, oldNote, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { rememberPrivateSpaces } from '@/vault/private-setting.ts';

const CLI = path.resolve(import.meta.dir, '../../../src/cli/index.ts'), PRIVATE = process.env.ORACLE_PRIVATE_SPACES!;
function mine(list: string | undefined, ...args: string[]) {
  const child = Bun.spawnSync([process.execPath, 'run', CLI, 'mine', path.join(repoRoot, 'ψ/memory/learnings'), '--db-path', dbPath, ...args], {
    env: { ...process.env, NODE_ENV: 'test', ORACLE_DB_PATH: dbPath, ORACLE_REPO_ROOT: repoRoot, ORACLE_PRIVATE_SPACES: list } });
  const rows = dbMod.sqlite.query("SELECT source_file AS file FROM oracle_documents WHERE created_by = 'mine' ORDER BY 1").all() as Array<{ file: string }>;
  return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString(), rows: rows.map(({ file }) => file) };
}
beforeEach(() => {
  clear();
  oldNote('learning_2026-12-02_first', '# Note\n\nthe mossgate words of a private space, long enough to be a note\n');
  write('ψ/memory/learnings/2026-12-03_open.md', '# Open\n\na pebble for everybody, long enough to be a note\n');
});

test('without the list of a server that has private spaces: refused, it says what is missing, and nothing is stored', () => {
  rememberPrivateSpaces(dbMod.sqlite); // what the server writes down at its start
  for (const args of [[], ['--dry-run']]) expect(mine(undefined, ...args)).toEqual({ code: 1, text: expect.stringContaining('ORACLE_PRIVATE_SPACES is not set here'), rows: [] });
  expect(mine(PRIVATE)).toMatchObject({ code: 0, rows: ['mine/learnings/2026-12-03_open.md'] });
}, 30_000);

test('where the server has no private space nothing is asked', () => {
  process.env.ORACLE_PRIVATE_SPACES = '';
  try { rememberPrivateSpaces(dbMod.sqlite); } finally { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; }
  expect(mine(undefined)).toMatchObject({ code: 0, rows: ['mine/learnings/2026-12-02_first.md', 'mine/learnings/2026-12-03_open.md'] });
}, 30_000);
