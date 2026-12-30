// What a trace of a private space found lies in a file that no row of that space names. The move takes the file home under a name without words, and the trace names it by that. A run of an
// older build gave the default space rows of the file: the move takes them out. What it leaves, because it is not certain, is still known by the name the file had, and stays closed.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, longText, move, oldTrace, plan, read, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/one', FOUND = 'ψ/memory/learnings/2026-12-03_trace-where-is-the-ferry.md', AT = path.join(ALL, PROJECT, FOUND);
const WORD = 'ferrymark', TEXT = longText(WORD), run = (folder = repoRoot) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: folder, append: true, backup: false }));
const oldRun = async (folder?: string) => { delete process.env.ORACLE_PRIVATE_SPACES; try { await run(folder); } finally { process.env.ORACLE_PRIVATE_SPACES = 'relic'; } };
const rows = () => (sqlite.query("SELECT id FROM oracle_documents WHERE COALESCE(tenant_id, 'default') = 'default' ORDER BY id").all() as Array<{ id: string }>).map(({ id }) => id);
beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

const EDITS: Record<string, (text: string) => string> = {
  'as it was written': (text) => text, 'edited by hand since': (text) => text.replace(/\n(\S[^\n]*)\n?$/, '\nanother last line, written by hand and long enough to be one\n'), 'written anew by hand': (text) => text.replace(/\n---\n[^]*$/, `\n---\n\n${longText('thistledown')}\n`),
};
const COPIES: Record<string, () => Promise<unknown>> = {
  'the run read the file': async () => { await oldRun(); },
  'a project has a copy under its name, too': async () => { fs.mkdirSync(path.dirname(AT), { recursive: true }); fs.copyFileSync(path.join(repoRoot, FOUND), AT); await oldRun(); await oldRun(path.join(ALL, PROJECT)); },
  'a project had a copy that is gone': async () => { fs.mkdirSync(path.dirname(AT), { recursive: true }); fs.copyFileSync(path.join(repoRoot, FOUND), AT); await oldRun(path.join(ALL, PROJECT)); fs.unlinkSync(AT); },
};
for (const project of [PROJECT, null]) for (const [copied, copy] of Object.entries(COPIES)) for (const [state, edit] of Object.entries(EDITS)) test(`what a private trace found ${project ? 'for a project' : 'for no project'}, ${state}; ${copied}: nobody reads it before the move, after it, or after the next run`, async () => {
  write(FOUND, `---\ntitle: t\n${project ? `project: ${project}\n` : ''}trace_query: "question t1"\n---\n\n${TEXT}\n`);
  await copy(); const ids = rows(); expect(ids.length).toBeGreaterThan(0);
  oldTrace('t1', 'relic', [FOUND]); // an older build did not ask whose the file is
  write(FOUND, edit(read(FOUND))); refreshClosed(sqlite, repoRoot);
  const seen = async () => { refreshClosed(sqlite, repoRoot); const left = rows(); return [closedAmong(sqlite, left).size === left.length, (await shownTo(undefined, FOUND, ids, WORD)), (await shownTo(undefined, `${PROJECT}/${FOUND}`, ids, WORD))]; };
  expect(await seen()).toEqual([true, [], []]);
  expect(plan().files.map(({ from }) => from)).toEqual([FOUND]);
  move();
  expect([fs.existsSync(path.join(repoRoot, FOUND)), await seen()]).toEqual([false, [true, [], []]]);
  await run();
  expect(await seen()).toEqual([true, [], []]);
});
