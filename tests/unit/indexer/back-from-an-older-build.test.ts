/**
 * An older build ran on this server again. It writes a private space's hand-offs, findings and notes into the shared folder, and they are later than
 * the time this server has. docs/private-spaces.md says what to do before this build is started again: the command there, as a person copies it.
 */
import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { backup, clear, dbMod, longText, move, oldNote, plan, read, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { emptyDatabase, privateList, run } from '@tests/_support/rebuild-kit.ts';
import { closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';

const { sqlite } = dbMod, KEY = 'private_handoffs_before', FILE = 'ψ/tenants/.private-since', DAY = 86_400_000, START = Date.now() - 5 * DAY;
const DOCS = fs.readFileSync(path.join(import.meta.dir, '../../../docs/private-spaces.md'), 'utf-8');
const between = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10), ID = `learning_${between}_fern`;
const HANDOFF = `ψ/inbox/handoff/${between}_10-30_x.md`, FINDING = `ψ/memory/learnings/${between}_trace-x.md`, COPY = 'ψ/memory/learnings/second-name.md', OWN = `ψ/memory/learnings/${between}_pebble.md`;
const closed = () => { refreshClosed(sqlite, repoRoot); return [...closedFiles(sqlite, [HANDOFF, FINDING, COPY, OWN], 'default')].sort(); };
beforeEach(() => {
  clear(); emptyDatabase(); privateList('quokka');
  dbMod.setSetting(KEY, String(START));
  refreshClosed(sqlite, repoRoot);
});
afterEach(() => privateList('quokka'));
function olderBuild(): void {
  write(HANDOFF, 'a mossgate hand-off of the private space\n'); write(FINDING, 'what a private trace found in the mossgate\n'); write(OWN, '# Pebble\n\na pebble of the default space, long enough to be a note\n');
  oldNote(ID, longText('mossgate'), 'quokka');
  sqlite.query('UPDATE oracle_documents SET created_at = ?1, indexed_at = ?1, updated_at = ?1 WHERE id = ?2').run(Date.now() - 2 * DAY, ID);
  write(COPY, longText('mossgate'));
}

test('the command of the docs closes what the older build wrote in between, and the run counts it; before it that was open', async () => {
  olderBuild();
  expect([read(FILE), closed()]).toEqual([`${new Date(START).toISOString()}\n`, []]);
  const command = /`(date -u [^`]+ > ψ\/tenants\/\.private-since)`/.exec(DOCS)![1]!;
  expect(Bun.spawnSync(['sh', '-c', command], { cwd: repoRoot }).exitCode).toBe(0);
  await Bun.sleep(5); // a reader knows a new list by its time
  expect(closed()).toEqual([HANDOFF, COPY, FINDING].sort());
  const said = (await run()).join('\n');
  expect(said).toMatch(/\b2 hand-off\(s\) or finding\(s\) of a trace name no space/);
  expect(said).not.toContain('counts as none');
  const { handoffs, lostTraces } = plan();
  expect([closed(), handoffs.length, lostTraces.length]).toEqual([[HANDOFF, COPY, FINDING].sort(), 1, 1]);
});

test('an undo of the move does not do it: the database it puts back has the earlier time', () => {
  oldNote('learning_2026-11-01_vole', longText('vole'), 'quokka');
  const dir = backup();
  expect(move(undefined, { backup: dir }).moved).toBe(1);
  const saved = new Database(path.join(dir, 'oracle.db'), { readonly: true });
  try { expect(saved.query('SELECT value FROM settings WHERE key = ?').get(KEY)).toEqual({ value: String(START) }); } finally { saved.close(); }
  expect(read(FILE)).toBe(`${new Date(START).toISOString()}\n`);
});
