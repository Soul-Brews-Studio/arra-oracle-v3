// The list of what is closed is made for the place where this server keeps its notes: its notes root and its vault. An index run of another folder, a project picked on the
// ψ Vaults page or named on the command line, does not make it anew from there, and brings none of the rules for files that name nobody into that folder.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, dbPath, oldNote, repoRoot, root, runWithTenant, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { getIngestJob, startIngest } from '@/indexer/vault-ingest.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), ONE = 'github.com/acme/one', TWO = 'github.com/acme/two', SINCE = 'ψ/tenants/.private-since';
const TIDES = Array.from({ length: 20 }, (_, i) => `Line ${i} of the harbour page tells how the tide of day ${i} was, and the keeper wrote it down with care.`);
const text = (word: string) => `# About ${word}\n\nThe ${word} stands at the harbour, and this line is long enough to be a note of its own.\n`;
const put = (project: string, file: string, words: string) => { const at = path.join(ALL, project, file), old = new Date('2026-02-01'); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, words); fs.utimesSync(at, old, old); };
/** The button of the ψ Vaults page. */
async function ingest(...projects: string[]): Promise<void> {
  const started = await startIngest({ projects, space: 'default', roots: [ALL], tenant: undefined });
  if (!started.ok) throw new Error(started.error);
  for (let i = 0; i < 500 && getIngestJob(started.job.id)!.status === 'running'; i += 1) await Bun.sleep(10);
  expect(getIngestJob(started.job.id)!.results).toEqual(projects.map((project) => ({ project, ok: true })));
}
/** The rows the owner is shown of the files of a project whose text has the word. */
const shown = (word: string) => { const ids = (sqlite.query("SELECT f.id FROM oracle_fts f JOIN oracle_documents d ON d.id = f.id WHERE oracle_fts MATCH ? AND d.tenant_id = 'default'").all(word) as Array<{ id: string }>).map(({ id }) => id); return ids.length - closedAmong(sqlite, ids).size; };
const PRIVATE_HANDOFF = 'ψ/inbox/handoff/2026-01-05_10-30_lantern.md';
const readers = async (file: string, word: string) => (await Promise.all([undefined, 'cedar', '*'].flatMap((who) => ['oracle_read by path', 'GET /api/file', 'oracle_inbox', 'GET /api/inbox'].map(async (door) => ((await READERS[door]!(who, file)).includes(word) ? [`${who ?? 'nobody'}: ${door}`] : []))))).flat();

beforeEach(() => {
  clear(); fs.rmSync(ALL, { recursive: true, force: true });
  write(PRIVATE_HANDOFF, text('lantern')); // an old hand-off in the server's own inbox: nobody knows whose
  write('ψ/memory/learnings/2026-12-01_bread.md', text('bread'));
  refreshClosed(sqlite, repoRoot);
});
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

test('hand-offs and trace pages of a project are read like its other pages: right after the ingest, after the next count, and after an edit', async () => {
  const FILES = { oldhandoff: 'ψ/inbox/handoff/2026-01-10_10-30_next.md', newhandoff: 'ψ/inbox/handoff/2026-12-23_09-15_other.md', tracepage: 'ψ/memory/learnings/2026-01-12_trace-the-root-cause.md', plainpage: 'ψ/memory/learnings/2026-01-13_plain.md' };
  const all = () => Object.fromEntries(Object.keys(FILES).map((word) => [word, shown(word)])), each = Object.fromEntries(Object.keys(FILES).map((word) => [word, 1]));
  for (const [word, file] of Object.entries(FILES)) put(ONE, file, text(word));
  await ingest(ONE);
  expect(all()).toEqual(each);
  await countPrivateNotes();
  expect(all()).toEqual(each);
  await ingest(ONE);
  expect(all()).toEqual(each);
  put(ONE, FILES.oldhandoff, text('oldhandoff edited')); put(ONE, FILES.tracepage, text('tracepage edited'));
  await ingest(ONE);
  expect([shown('oldhandoff AND edited'), shown('tracepage AND edited')]).toEqual([1, 1]);
  await countPrivateNotes();
  expect([shown('oldhandoff AND edited'), shown('tracepage AND edited')]).toEqual([1, 1]);
  expect(fs.existsSync(path.join(ALL, ONE, SINCE))).toBe(false);
  expect(fs.existsSync(path.join(repoRoot, SINCE))).toBe(true);
});

test("after the ingest of a project what is closed in the server's own folders is still closed", async () => {
  const stray = 'ψ/memory/learnings/2026-01-07_a-copy-by-hand.md', words = `# Private\n\n${text('mossgate')}and a second line that nobody else has written anywhere\n`;
  oldNote('learning_2026-01-06_private', words); write(stray, words);
  put(ONE, 'ψ/memory/learnings/2026-01-13_plain.md', text('plainpage'));
  refreshClosed(sqlite, repoRoot);
  const look = async () => ({ list: [...closedFiles(sqlite, [PRIVATE_HANDOFF, stray], 'default')], handoff: await readers(PRIVATE_HANDOFF, 'lantern'), stray: await readers(stray, 'mossgate') });
  expect(await look()).toEqual({ list: [PRIVATE_HANDOFF, stray], handoff: [], stray: [] });
  await ingest(ONE);
  expect(await look()).toEqual({ list: [PRIVATE_HANDOFF, stray], handoff: [], stray: [] });
});

test('a hand-off in a project of the vault itself stays closed, whichever folder the run is started on', async () => {
  const vault = path.join(process.env.GHQ_ROOT!, 'github.com/acme/vault'), file = `${ONE}/ψ/inbox/handoff/2026-01-05_10-30_vaulted.md`;
  fs.mkdirSync(path.dirname(path.join(vault, file)), { recursive: true }); fs.writeFileSync(path.join(vault, file), text('vaulted'));
  fs.mkdirSync(path.join(vault, ONE, 'ψ/memory/learnings'), { recursive: true }); fs.writeFileSync(path.join(vault, ONE, 'ψ/memory/learnings/2026-01-06_open.md'), text('openpage'));
  dbMod.setSetting('vault_repo', 'github.com/acme/vault');
  try {
    refreshClosed(sqlite, repoRoot);
    expect([...closedFiles(sqlite, [file], 'default')]).toEqual([file]);
    for (const dir of [path.join(vault, ONE), vault]) {
      const { runOracleReindex } = await import('@/indexer/runner.ts');
      await runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
      expect([dir === vault, shown('vaulted'), shown('openpage') > 0]).toEqual([dir === vault, 0, true]);
    }
    await countPrivateNotes();
    expect(shown('vaulted')).toBe(0);
  } finally { sqlite.query("DELETE FROM settings WHERE key = 'vault_repo'").run(); fs.rmSync(vault, { recursive: true, force: true }); }
});

test("a page with the whole of an old private note keeps its rows, closed and counted, while other folders are indexed", async () => {
  asBefore(await learnIn('relic', TIDES.join('\n')));
  const list = process.env.ORACLE_PRIVATE_SPACES, whole = `# A page of tides\n\n${TIDES.join('\n')}\n`, rows = () => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file LIKE '%_tides.md' ORDER BY id").all() as Array<{ id: string }>).map(({ id }) => id);
  write('ψ/memory/learnings/2026-12-20_tides.md', whole); put(ONE, 'ψ/memory/learnings/2026-12-21_tides.md', whole); fs.utimesSync(path.join(ALL, ONE, 'ψ/memory/learnings/2026-12-21_tides.md'), new Date(), new Date());
  delete process.env.ORACLE_PRIVATE_SPACES; // an older build has read both
  try { await reindex(); await ingest(ONE); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
  refreshClosed(sqlite, repoRoot);
  const made = rows();
  expect(made.length).toBeGreaterThan(3);
  put(TWO, 'ψ/memory/learnings/2026-01-13_plain.md', text('plainpage'));
  await ingest(TWO); await ingest(TWO); await reindex();
  expect(rows()).toEqual(made);
  expect(closedAmong(sqlite, made).size).toBe(made.length);
});

test('a run of a shell whose notes root is a project makes no list for that project: it leaves the one of the server as it is, and adds the rows it finds itself', async () => {
  const REPO = path.resolve(import.meta.dir, '../../..'), dir = path.join(ALL, ONE), own = 'ψ/inbox/handoff/2026-01-10_10-30_next.md', whole = 'ψ/memory/learnings/2026-12-21_tides.md';
  asBefore(await learnIn('relic', TIDES.join('\n')));
  const list = process.env.ORACLE_PRIVATE_SPACES, copy = 'ψ/memory/learnings/2026-12-20_tides.md', copied = () => sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ? ORDER BY id').all(copy);
  write(copy, `${TIDES.join('\n')}\n`); delete process.env.ORACLE_PRIVATE_SPACES; // an older build has read it
  try { await reindex(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
  refreshClosed(sqlite, repoRoot);
  const before = copied();
  put(ONE, own, text('oldhandoff')); put(ONE, whole, `# A page of tides\n\n${TIDES.join('\n')}\n`); fs.utimesSync(path.join(dir, whole), new Date(), new Date());
  const child = Bun.spawnSync([process.execPath, path.join(REPO, 'src/indexer/cli.ts'), '--append'], { cwd: REPO, env: { ...process.env, ORACLE_DB_PATH: dbPath, ORACLE_REPO_ROOT: dir, ORACLE_PRIVATE_SPACES: 'relic' } });
  expect([child.exitCode, child.stdout.toString() + child.stderr.toString()]).toEqual([0, expect.stringContaining('Indexing complete!')]);
  const made = (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default'").all(whole) as Array<{ id: string }>).map(({ id }) => id);
  expect([shown('oldhandoff'), made.length > 0, closedAmong(sqlite, made).size]).toEqual([1, true, made.length]);
  expect([before.length > 0, copied()]).toEqual([true, before]); // that page has a file of its own among the notes of the server, which this run does not see
  expect([...closedFiles(sqlite, [PRIVATE_HANDOFF, own], 'default')]).toEqual([PRIVATE_HANDOFF]);
  expect(await readers(PRIVATE_HANDOFF, 'lantern')).toEqual([]);
  expect(fs.existsSync(path.join(dir, SINCE))).toBe(false);
}, 30_000);
