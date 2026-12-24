// The owner finds a page of his own closed because of its words. What docs/private-spaces.md and `notes give-back` say helps, tried word for word: take the lines of the private
// note out of the page and index it again, or learn its text anew. It helps in the notes folder and in the folder of a project, whatever an earlier run stored of the page.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { call, READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, repoRoot, root, runWithTenant, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, found, headersOf, learnIn, oldRun, reindex } from '@tests/_support/space-notes-kit.ts';
import { giveBack } from '@/cli/notes/give-back.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';
import { vaultOf } from '@/vault/vault-of.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), VAULT = path.join(process.env.GHQ_ROOT!, 'github.com/ann/notes'), PROJECT = 'github.com/acme/app', NAME = 'ψ/memory/learnings/2026-12-20_page.md';
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`).join('\n');
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const PLACES = {
  'the notes folder': { file: path.join(repoRoot, NAME), row: NAME, run: () => reindex() },
  'a project folder, the project in a column': { file: path.join(ALL, PROJECT, NAME), row: NAME, run: () => runOn(path.join(ALL, PROJECT)) },
  'a project folder, the project in the path': { file: path.join(ALL, PROJECT, NAME), row: `${PROJECT}/${NAME}`, run: () => runOn(ALL) },
  'a project of the vault': { file: path.join(VAULT, PROJECT, NAME), row: `${PROJECT}/${NAME}`, run: () => runOn(VAULT) },
} as const;
type Place = (typeof PLACES)[keyof typeof PLACES];
const withVault = (place: Place) => dbMod.setSetting('vault_repo', place === PLACES['a project of the vault'] ? 'ann/notes' : '');
const put = (place: Place, text: string) => { fs.mkdirSync(path.dirname(place.file), { recursive: true }); fs.writeFileSync(place.file, text); };
const open = (word: string, place: Place) => { const ids = found(word, 'default').filter((id) => sourceOf(id) === place.row); return ids.length - closedAmong(sqlite, ids).size; };
const WHOLE = `# A page\n\n${lines('harbour', 20)}\n\n## Mine\n\n${lines('garden', 6)}\n`, WITHOUT = `# A page\n\n## Mine\n\n${lines('garden', 6)}\n`;
let note = '';
beforeEach(async () => {
  clear(); for (const dir of [ALL, VAULT]) fs.rmSync(dir, { recursive: true, force: true });
  write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); write('ψ/memory/learnings/2026-12-02_salt.md', 'a line about salt\n');
  note = asBefore(await learnIn('relic', lines('harbour', 20)));
});
afterAll(() => { dbMod.setSetting('vault_repo', ''); for (const dir of [ALL, VAULT]) fs.rmSync(dir, { recursive: true, force: true }); });

for (const [where, place] of Object.entries(PLACES)) for (const by of ['an older build', 'this build'] as const)
  test(`a page in ${where} that ${by} read: closed with the note in it, open once its lines are out`, async () => {
    withVault(place); put(place, WHOLE);
    if (by === 'this build') await place.run();
    else if (place === PLACES['the notes folder']) await oldRun('default');
    else { const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { await place.run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } }
    refreshClosed(sqlite, repoRoot); await countPrivateNotes();
    expect([open('garden', place), open('harbour', place)]).toEqual([0, 0]);
    put(place, WITHOUT); await place.run();
    expect([open('garden', place) > 0, open('harbour', place)]).toEqual([true, 0]);
    await countPrivateNotes();
    expect([open('garden', place) > 0, open('harbour', place)]).toEqual([true, 0]);
    expect([...closedFiles(sqlite, [place.row], 'default')]).toEqual([]);
    if (place === PLACES['the notes folder']) for (const door of ['oracle_read by path', 'GET /api/file']) expect(await READERS[door]!(undefined, NAME)).toContain('the garden wrote it');
    const before = (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' AND superseded_by IS NOT NULL").all(place.row) as Array<{ id: string }>).map(({ id }) => id);
    expect([closedAmong(sqlite, before).size, countPrivateLeft(sqlite, repoRoot)]).toMatchObject([before.length, { copies: 0, unsure: before.length, quotes: 0 }]); // the page of before stays closed and counted
  });

for (const [where, place] of Object.entries(PLACES)) if (place !== PLACES['the notes folder']) test(`a page in ${where} is edited and has the whole note still: what it says now is stored, closed`, async () => {
  withVault(place); put(place, WHOLE); await place.run(); await countPrivateNotes();
  put(place, `${WHOLE}\n## Later\n\n${lines('orchard', 4)}\n`); await place.run();
  const ids = found('orchard', 'default').filter((id) => sourceOf(id) === place.row);
  expect([ids.length > 0, closedAmong(sqlite, ids).size]).toEqual([true, ids.length]);
});

for (const [where, place] of Object.entries(PLACES)) test(`a page in ${where}: \`notes give-back\` refuses it and says what helps, and what it says helps`, async () => {
  withVault(place); put(place, WHOLE); await place.run();
  const among = place === PLACES['the notes folder'] || place === PLACES['a project of the vault'], names = among ? [place.row] : [place.row, place.file];
  for (const file of names) expect(() => giveBack(sqlite, { root: repoRoot, vaultRoot: vaultOf(sqlite), file, by: 'ann', apply: true })).toThrow(/private note.*Take the lines of that note out of it and index it again.*Or learn the text anew/s);
  const text = lines('harbour', 20) + '\n' + lines('garden', 6), id = await learnIn('default', text), file = sourceOf(id)!;
  for (const next of [() => undefined, countPrivateNotes, () => reindex(), place.run, countPrivateNotes]) {
    await next();
    expect([found('garden', 'default').includes(id), closedAmong(sqlite, [id]).size, (await READERS['oracle_read by path']!(undefined, file)).includes('the garden wrote it')]).toEqual([true, 0, true]);
  }
  expect(open('garden', place)).toBe(0); // the page itself is as closed as it was
});

test('of the first words of the note only a hash is left: nobody can say that the page has none of them, so it stays closed', async () => {
  note = asBefore(await learnIn('relic', lines('pier', 2)));
  const page = PLACES['the notes folder'], file = sourceOf(note)!, body = fs.readFileSync(path.join(repoRoot, file), 'utf-8').replace(/^---\n[\s\S]*?\n---\n+/, '');
  put(page, body); await oldRun('default');
  expect((await call('PATCH', `/api/doc/${note}`, { content: 'the keeper said other words' }, headersOf('relic'))).status).toBe(200); fs.unlinkSync(path.join(repoRoot, file));
  refreshClosed(sqlite, repoRoot);
  expect([...closedFiles(sqlite, [NAME], 'default')]).toEqual([NAME]);
  put(page, `${lines('pier', 1)}\n${lines('garden', 6)}\n`); await reindex();
  expect([...closedFiles(sqlite, [NAME], 'default')]).toEqual([NAME]);
  expect(open('garden', page)).toBe(0);
});
