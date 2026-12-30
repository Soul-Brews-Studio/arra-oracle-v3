// Since when have the private spaces of this server had folders of their own? Since it listens: nobody has written anything to it before. The first list of closed notes takes a while
// on a large folder, and what somebody without a space leaves in the inbox meanwhile is his own and open (src/indexer/private-since.ts).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, exists, read, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { toolContext } from '@tests/_support/note-writers-kit.ts';
import { closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { countPrivateNotes, countPrivateNotesSoon } from '@/server/private-notes-left.ts';
import { handleHandoff } from '@/tools/handoff.ts';

const { sqlite } = dbMod, PRIVATE = process.env.ORACLE_PRIVATE_SPACES!, KEY = 'private_handoffs_before', FILE = 'ψ/tenants/.private-since', INBOX = 'ψ/inbox/handoff', OLD = `${INBOX}/2026-01-05_10-30_old.md`;
beforeEach(() => { clear(); write(OLD, 'a pebble from before\n'); const at = new Date('2026-01-05T10:30:00Z'); fs.utimesSync(path.join(repoRoot, OLD), at, at); });
afterEach(async () => { sqlite.exec('DROP TRIGGER IF EXISTS nothing_written'); process.env.ORACLE_PRIVATE_SPACES = PRIVATE; await Bun.sleep(60); await countPrivateNotes(); });
/** What the server calls in the turn it began to listen. */
const start = () => { const before = Date.now(); countPrivateNotesSoon(); return { before, after: Date.now(), at: Number(dbMod.getSetting(KEY)) }; };

test('the time is there before any list is, and what is left in the inbox right after it stays open; the hand-off from before is closed', async () => {
  const { before, after, at } = start();
  expect([at >= before, at <= after, read(FILE), dbMod.getSetting('private_closed_notes')]).toEqual([true, true, `${new Date(at).toISOString()}\n`, null]);
  await handleHandoff(toolContext(), { content: 'the pebble of the first second', slug: 'first' } as never);
  const mine = fs.readdirSync(path.join(repoRoot, INBOX)).filter((name) => name.includes('first')).map((name) => `${INBOX}/${name}`);
  expect(mine).toHaveLength(1);
  refreshClosed(sqlite, repoRoot); // the first list
  expect([...closedFiles(sqlite, [OLD, ...mine], 'default')]).toEqual([OLD]);
  expect(Number(dbMod.getSetting(KEY))).toBe(at);
});

test('a start that cannot write it is a start all the same, and the first list takes the time', () => {
  sqlite.exec(`CREATE TRIGGER nothing_written BEFORE INSERT ON settings WHEN NEW.key = '${KEY}' BEGIN SELECT RAISE(ABORT, 'locked'); END`);
  start();
  expect([dbMod.getSetting(KEY), exists(FILE)]).toEqual([null, false]);
  sqlite.exec('DROP TRIGGER nothing_written');
  refreshClosed(sqlite, repoRoot);
  expect(read(FILE)).toBe(`${new Date(Number(dbMod.getSetting(KEY))).toISOString()}\n`);
});

test('without a private space no time is taken', () => {
  process.env.ORACLE_PRIVATE_SPACES = '';
  start();
  expect([dbMod.getSetting(KEY), exists('ψ/tenants')]).toEqual([null, false]);
});
