// Where a file lies comes before who had it first: a run for the default space read a private space's file before that space ever
// indexed or learned anything. In nobody's ground the order decides, and what default had first is listed by name for its owner.
import { afterAll, beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { oldRun as oldPrivateRun, reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, exists, plan, read, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { notesCommand } from '@/cli/commands/notes.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { groundReader, privateOwnersOf } from '@/middleware/private-ground.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
const { sqlite } = dbMod, TEXT = '# By hand\n\nthe thistledown words, written by hand and long enough to be found again\n';
/** What an old run for the default space left: it read these folders too. */
const oldRun = (id: string, file: string) => {
  sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES (?, 'default', 'learning', ?, '[]', 1, 1, 1, 'indexer')").run(id, file);
  sqlite.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(id, TEXT);
};
const shownTo = async (who: string | undefined, file: string) => { const out: string[] = []; for (const [name, ask] of Object.entries(READERS)) if ((await ask(who, file)).includes('thistledown')) out.push(name); return out; };
const link = path.join(repoRoot, 'ψ/writing'), project = path.join(repoRoot, 'github.com');
const away = (at: string) => { if (fs.lstatSync(at, { throwIfNoEntry: false })) fs.renameSync(at, path.join(root, `away-${Math.random().toString(36).slice(2)}`)); };
beforeEach(() => { clear(); away(link); away(project); });
afterAll(() => { away(link); away(project); });

const GROUND: Array<[string, string, () => void]> = [
  ['its own folder', 'ψ/tenants/relic/memory/learnings/by-hand.md', () => {}],
  ['a project of its name', 'github.com/acme/relic/ψ/memory/learnings/by-hand.md', () => {}],
  ['a linked folder', 'ψ/writing/by-hand.md', () => { fs.mkdirSync(path.join(repoRoot, 'ψ/tenants/relic/desk'), { recursive: true }); fs.symlinkSync(path.join(repoRoot, 'ψ/tenants/relic/desk'), link); }],
];
for (const [name, file, before] of GROUND) test(`${name}: default had it first, the private space never: closed, counted, still there`, async () => {
  before(); write(file, TEXT); oldRun('hand_0', file); refreshClosed(sqlite, repoRoot);
  expect([...closedAmong(sqlite, ['hand_0'])]).toEqual(['hand_0']);
  for (const who of ['default', undefined, '*', 'cedar']) expect([who, await shownTo(who, file)]).toEqual([who, []]);
  expect(countPrivateLeft(sqlite, repoRoot)).toMatchObject({ unsure: 1, copies: 0, files: 0 });
  expect(plan()).toMatchObject({ left: [file], openFirst: [] });
  expect([read(file), sqlite.query("SELECT count(*) AS n FROM oracle_documents WHERE id = 'hand_0'").get()]).toEqual([TEXT, { n: 1 }]);
});

test('nobody\'s ground, default first: open, its own, and its name is in the dry run for the owner only', async () => {
  const file = 'ψ/memory/learnings/plain.md';
  write(file, TEXT); await reindex();
  sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES ('relic:plain_0', 'relic', 'learning', ?, '[]', 1, 1, 1, 'indexer')").run(file);
  refreshClosed(sqlite, repoRoot);
  expect(await shownTo('default', file)).toContain('GET /api/file');
  expect(plan()).toMatchObject({ openFirst: [file], left: [] });
  expect(JSON.stringify(countPrivateLeft(sqlite, repoRoot))).not.toContain('plain');
  const said: string[] = [], log = spyOn(console, 'log').mockImplementation((line: string) => { said.push(line); }), tty = process.stdout.isTTY;
  try {
    process.stdout.isTTY = false; // a log
    await notesCommand(['move-private-files']);
    expect([said.join('\n').includes('OPEN, LOOK BEFORE'), said.join('\n').includes('plain.md')]).toEqual([true, false]);
    said.length = 0; await notesCommand(['move-private-files', '--names']);
    expect(said.join('\n')).toContain(file);
  } finally { log.mockRestore(); process.stdout.isTTY = tty; }
});

test('nobody\'s ground, the private space first: closed, counted, and not in that list', async () => {
  const file = 'ψ/memory/learnings/plain.md';
  write(file, TEXT); await oldPrivateRun('relic'); await reindex();
  expect(await shownTo('default', file)).toEqual([]);
  expect(plan()).toMatchObject({ openFirst: [], left: [file] });
  expect(exists(file)).toBe(true);
});

test('whose ground: a name, a link, and the root\'s own ψ, which is the shared one wherever it lies', () => {
  expect(['ψ/tenants/RELIC/a.md', 'github.com/acme/relic/ψ/a.md', 'github.com/relic/x/ψ/a.md', 'ψ/tenants/cedar/a.md', 'ψ/memory/relic.md'].map((file) => privateOwnersOf(file)[0])).toEqual(['relic', 'relic', 'relic', undefined, undefined]);
  const server = path.join(root, 'server'), vault = path.join(root, 'github.com/relic/home/ψ');
  fs.mkdirSync(path.join(vault, 'tenants/relic'), { recursive: true }); fs.mkdirSync(server, { recursive: true }); fs.symlinkSync(vault, path.join(server, 'ψ'));
  for (const name of ['shared.md', 'tenants/relic/own.md']) fs.writeFileSync(path.join(vault, name), 'x');
  const groundOf = groundReader([server]);
  expect([groundOf('ψ/shared.md'), groundOf('ψ/tenants/relic/own.md')]).toEqual([undefined, 'relic']);
});
