// A vector gives its text back by itself, a hit needs no row. So a vector run over the files embeds nothing that is closed: no finding that names nobody, no page of the notes
// folder with a private note in it; and in the folder of a project no such page either, though no list has it before an index run read it.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, dbPath, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn } from '@tests/_support/space-notes-kit.ts';
import { closeFirst, refreshClosed } from '@/indexer/closed-notes.ts';
import { loadVaultVectorDocuments } from '@/routes/vector/indexer-source.ts';

const PROJECT = path.join(root, 'data/all-vaults/github.com/acme/one'), DIR = 'ψ/memory/learnings';
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`).join('\n');
const put = (name: string, text: string) => { fs.mkdirSync(path.join(PROJECT, DIR), { recursive: true }); fs.writeFileSync(path.join(PROJECT, DIR, name), text); };
/** Which of the words are in a text that is embedded. */
const embedded = (dir: string) => { const all = loadVaultVectorDocuments(dir, dbPath).docs.map((doc) => doc.document).join('\n'); return ['kelp', 'harbour', 'garden', 'bread', 'orchard'].filter((word) => all.includes(`of the ${word} page`)); };
const without = (run: () => void) => { const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } };

beforeEach(async () => { clear(); fs.rmSync(PROJECT, { recursive: true, force: true }); asBefore(await learnIn('relic', lines('harbour', 20))); });
afterAll(() => fs.rmSync(PROJECT, { recursive: true, force: true }));

test('in the notes folder: the page of the owner, and nothing of a finding that names nobody or of a page with a private note in it', () => {
  write(`${DIR}/2026-01-12_trace-the-tide.md`, `# Finding\n\n${lines('kelp', 3)}\n`); write(`${DIR}/2026-12-20_tides.md`, `# My tides\n\n${lines('harbour', 20)}\n\n${lines('garden', 2)}\n`); write(`${DIR}/2026-12-01_bread.md`, `# Bread\n\n${lines('bread', 3)}\n`);
  refreshClosed(dbMod.sqlite, repoRoot);
  expect(embedded(repoRoot)).toEqual(['bread']);
  without(() => expect(embedded(repoRoot)).toEqual(['kelp', 'harbour', 'garden', 'bread'])); // where no space is private, all of it
});

test('in the notes folder: a row an index run has closed just now, before any list says the file is', () => {
  write(`${DIR}/2026-12-01_bread.md`, `# Bread\n\n${lines('bread', 3)}\n`); write(`${DIR}/2026-12-02_trees.md`, `# Trees\n\n${lines('orchard', 3)}\n`);
  refreshClosed(dbMod.sqlite, repoRoot);
  const ids = loadVaultVectorDocuments(repoRoot, dbPath).docs.filter((doc) => doc.document.includes('of the bread page')).map((doc) => doc.id);
  closeFirst(dbMod.sqlite, ids);
  expect([ids.length > 0, embedded(repoRoot)]).toEqual([true, ['orchard']]);
});

test('in the folder of a project that no index run has read: a page with a private note in it is left out, one that quotes a line of it and one that names nobody are not', () => {
  put('2026-12-20_tides.md', `# My tides\n\n${lines('harbour', 20)}\n\n${lines('garden', 2)}\n`); put('2026-12-21_trees.md', `# Trees\n\n${lines('orchard', 6)}\n\n${lines('harbour', 1)}\n`); put('2026-01-12_trace-the-tide.md', `# Finding\n\n${lines('kelp', 3)}\n`);
  refreshClosed(dbMod.sqlite, repoRoot);
  expect(embedded(PROJECT)).toEqual(['kelp', 'harbour', 'orchard']);
  expect(loadVaultVectorDocuments(PROJECT, dbPath).docs.filter((doc) => doc.document.includes('Line 1 of the harbour')).length).toBe(0);
});

test('in the notes folder: a page written after the last list was made is asked for the words of a private note too', () => {
  write(`${DIR}/2026-12-01_bread.md`, `# Bread\n\n${lines('bread', 3)}\n`); refreshClosed(dbMod.sqlite, repoRoot);
  write(`${DIR}/2026-12-20_tides.md`, `# My tides\n\n${lines('harbour', 20)}\n\n${lines('garden', 2)}\n`); write(`${DIR}/2026-12-21_trees.md`, `# Trees\n\n${lines('orchard', 6)}\n\n${lines('harbour', 1)}\n`);
  expect(embedded(repoRoot)).toEqual(['harbour', 'bread', 'orchard']); // the one line the page about trees quotes
  expect(loadVaultVectorDocuments(repoRoot, dbPath).docs.filter((doc) => doc.document.includes('Line 1 of the harbour') || doc.document.includes('of the garden page')).length).toBe(0);
});
