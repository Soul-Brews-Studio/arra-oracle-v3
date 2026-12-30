// What older builds really left, made with the real writers: an index of the vault repo, a hub sync, a mined folder. Each ran
// without knowing that a space is private. The dry run and health have to say so, whatever the vault setting is now, and the
// move takes every copy out, also one whose path and id say nothing.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found, longText, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, dbPath, fileOf, move, oldNote, own, plan, repoRoot, seed, sourceOf, vaultRoot } from '@tests/_support/move-notes-kit.ts';
import { indexVaultFiles, readVaultFiles } from '@/arra/vault-index.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { runOracleReindex } from '@/indexer/runner.ts';

const { sqlite } = dbMod;
const PROJECT = 'github.com/acme/app', PRIVATE = process.env.ORACLE_PRIVATE_SPACES!, root = process.env.ORACLE_REPO_ROOT!;
const LEARNED = 'learning_2026-12-03_mossgate', REMEMBERED = 'learning_2026-12-03_fernlock', OPEN = 'ψ/memory/learnings/2026-12-01_open.md';
beforeEach(clear);
afterEach(() => { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; process.env.ORACLE_REPO_ROOT = root; });

/** As the older build did it: no space is private to it, and it did not ask whose note a file is: the rows do not name one here. */
async function oldBuild(run: () => unknown): Promise<void> {
  process.env.ORACLE_PRIVATE_SPACES = '';
  sqlite.exec("UPDATE oracle_documents SET source_file = 'aside/' || source_file WHERE tenant_id = 'relic'");
  try { await run(); } finally { sqlite.exec("UPDATE oracle_documents SET source_file = substr(source_file, 7) WHERE tenant_id = 'relic' AND source_file LIKE 'aside/%'"); process.env.ORACLE_PRIVATE_SPACES = PRIVATE; process.env.ORACLE_REPO_ROOT = root; }
}
const inVault = (file: string, text: string) => {
  const to = path.join(vaultRoot, PROJECT, file);
  fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text);
};
const indexVault = () => oldBuild(() => { process.env.ORACLE_REPO_ROOT = vaultRoot; return runWithTenant(undefined, () => runOracleReindex({ repoRoot: vaultRoot, backup: false })); });
const outside = () => ['mossgate', 'fernlock'].flatMap((word) => found(word, 'default'));
const left = () => countPrivateLeft(sqlite, repoRoot);
function gone(): void {
  const before = outside().length;
  expect(before).toBeGreaterThan(2);
  expect(plan().counts.find(({ space }) => space === 'relic')!.copies).toBe(before);
  expect(left().copies).toBe(before);
  move();
  expect(outside()).toEqual([]);
  expect(left().copies).toBe(0);
  expect([found('mossgate', 'relic'), found('fernlock', 'relic')]).toEqual([[LEARNED], [REMEMBERED]]);
  expect(found('openpier', 'default').length).toBeGreaterThan(0); // everybody's own note stays
}

test('the vault was synced and its repo indexed: the copies have the project path, the notes have not', async () => {
  oldNote(LEARNED, longText('mossgate')); oldNote(REMEMBERED, longText('fernlock'));
  inVault(fileOf(LEARNED), longText('mossgate')); inVault(fileOf(REMEMBERED), longText('fernlock')); inVault(OPEN, longText('openpier'));
  await indexVault();
  gone();
});

test('the notes themselves have the project path, and the vault setting is gone', async () => {
  for (const [id, word] of [[LEARNED, 'mossgate'], [REMEMBERED, 'fernlock']] as const) {
    seed({ id, sourceFile: `${PROJECT}/${fileOf(id)}`, createdBy: 'oracle_learn', content: longText(word) }); own(id);
    inVault(fileOf(id), longText(word));
  }
  inVault(OPEN, longText('openpier'));
  await indexVault();
  gone(); // plan() has no vault
  expect(left().files).toBe(2); // where the files are is not known: said, not called done
});

test('a hub sync of the vault, and a mined folder', async () => {
  oldNote(LEARNED, longText('mossgate')); oldNote(REMEMBERED, longText('fernlock'));
  for (const [file, word] of [[fileOf(LEARNED), 'mossgate'], [fileOf(REMEMBERED), 'fernlock'], [OPEN, 'openpier']] as const) inVault(file, `---\ntitle: A ${word} title of its own\nshared_by: someone\n---\n\n${longText(word)}`);
  await oldBuild(async () => {
    indexVaultFiles(sqlite, 'org', readVaultFiles(vaultRoot));
    await runWithTenant(undefined, () => mineFolder({ dir: path.join(vaultRoot, PROJECT, 'ψ/memory/learnings'), dbPath } as never));
  });
  expect((sqlite.query('SELECT DISTINCT substr(source_file, 1, 4) AS p FROM oracle_documents ORDER BY 1').all() as { p: string }[]).map(({ p }) => p)).toEqual(['hub:', 'mine', 'ψ/me']);
  gone();
});

test('renamed before it was synced or mined: only the text says whose it is', async () => {
  oldNote(LEARNED, longText('mossgate')); oldNote(REMEMBERED, longText('fernlock'));
  inVault('ψ/memory/learnings/a.md', longText('mossgate')); inVault('ψ/memory/learnings/b.md', longText('fernlock')); inVault('ψ/memory/learnings/c.md', longText('openpier'));
  await indexVault();
  await oldBuild(async () => {
    indexVaultFiles(sqlite, 'org', readVaultFiles(vaultRoot));
    await runWithTenant(undefined, () => mineFolder({ dir: path.join(vaultRoot, PROJECT, 'ψ/memory/learnings'), dbPath } as never));
  });
  gone();
});

test('the same words that are not a copy stay: a note of default\'s own with its index rows, and rows from before the note', async () => {
  const text = longText('mossgate');
  seed({ id: 'hub:org:guide.md', sourceFile: 'hub:org/guide.md', createdBy: 'indexer', content: text }); // there first
  oldNote(LEARNED, text);
  seed({ id: 'learning_2026-12-04_mine', sourceFile: fileOf('learning_2026-12-04_mine'), createdBy: 'oracle_learn', content: text });
  seed({ id: 'learning_2026-12-04_mine_0', sourceFile: fileOf('learning_2026-12-04_mine'), createdBy: 'indexer', content: text });
  expect(plan().counts[0]!.copies).toBe(0);
  move();
  for (const id of ['hub:org:guide.md', 'learning_2026-12-04_mine', 'learning_2026-12-04_mine_0']) expect([id, sourceOf(id) !== undefined]).toEqual([id, true]);
});
