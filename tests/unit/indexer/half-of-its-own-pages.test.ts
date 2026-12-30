// A run that would take out more than half of the pages is on the wrong folder, or the folder is half there: it stops (src/indexer/smart-delete.ts). Rows that were read from the folder
// of a project (the Vaults page) are not taken out by a run of the notes folder, so they do not say that this is the right one: with enough of them any loss was less than half.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, root, write } from '@tests/_support/note-writers-kit.ts';

const { runOracleReindex } = await import('@/indexer/runner.ts'), { runWithTenant } = await import('@/middleware/tenant.ts');
const P = 'github.com/acme/site', THEIRS = path.join(root, 'data/all-vaults', P), AWAY = path.join(root, 'away'), page = (name: string) => `ψ/memory/learnings/2026-12-05_${name}.md`;
const text = (word: string, head = '') => `${head}# ${word}\n\nthe words of the page about ${word}, long enough to be a page of its own\n`;
const run = (at = repoRoot, append = false) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: at, append, backup: false }));
const files = (like: string) => (dbMod.sqlite.query("SELECT DISTINCT source_file AS f FROM oracle_documents WHERE created_by = 'indexer' AND source_file LIKE ?").all(like) as unknown[]).length;
const take = (from: number, to: number) => { for (let i = from; i < to; i += 1) fs.renameSync(path.join(repoRoot, page(`own-${i}`)), path.join(AWAY, `own-${i}.md`)); };

beforeEach(async () => {
  for (const table of ['oracle_fts', 'oracle_documents']) dbMod.sqlite.exec(`DELETE FROM ${table}`);
  dbMod.sqlite.exec("DELETE FROM settings WHERE key LIKE 'index_read_here:%'");
  for (const dir of [path.dirname(path.dirname(path.dirname(THEIRS))), path.join(repoRoot, 'ψ'), AWAY]) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(AWAY, { recursive: true });
  for (let i = 0; i < 10; i += 1) write(page(`own-${i}`), text(`own ${i}`));
  write(page('about-the-site'), text('the site', `---\nproject: ${P}\n---\n\n`)); // so the run speaks of the project too
  for (let i = 0; i < 30; i += 1) { const file = path.join(THEIRS, page(`site-${i}`)); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text(`site ${i}`)); }
  await run(THEIRS, true); await run();
  expect([files('%own-%'), files('%site-%')]).toEqual([10, 30]);
});

test('more than half of the pages of the notes folder are gone: the run stops and takes nothing out, however many rows of a project lie beside them', async () => {
  take(2, 10);
  await expect(run()).rejects.toThrow('Refusing to delete 8/11 docs (>50%)');
  expect([files('%own-%'), files('%site-%')]).toEqual([10, 30]);
});

test('fewer than half: their rows go, those of the project stay', async () => {
  take(6, 10);
  await run();
  expect([files('%own-%'), files('%site-%')]).toEqual([6, 30]);
});
