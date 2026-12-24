// Files a tool of an older build wrote into a shared folder with nothing that says for which space: old handoffs, and the
// learnings of a trace that no trace names. Closed to every caller, by every reader, counted, and never moved or deleted.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS, WRITERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, exists, move, oldTrace, plan, repoRoot, seed, vaultRoot, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { findClosed, refreshClosed } from '@/indexer/closed-notes.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
const HANDOFF = 'ψ/inbox/handoff/2026-01-05_10-30_quillmark-plan.md', LOST = 'ψ/memory/learnings/2026-01-05_trace-quillmark.md';
const old = () => { write(HANDOFF, '# quillmark\n\nthe quillmark handoff\n'); write(LOST, '---\ntitle: quillmark\ntrace_query: "q"\n---\n\nthe quillmark finding, long enough to be a note\n'); };
const left = () => countPrivateLeft(dbMod.sqlite, repoRoot);
const shownTo = async (who: string | undefined, files = [HANDOFF, LOST]) => {
  const out: string[] = [];
  for (const [reader, read] of Object.entries(READERS)) for (const file of files) if ((await read(who, file)).includes('quillmark')) out.push(`${reader}: ${file}`);
  return out;
};
beforeEach(clear);

test('no caller sees one, before and after an index run, and it is counted', async () => {
  old(); seed({ id: 'inbox_quillmark_0', sourceFile: HANDOFF, createdBy: 'indexer', content: 'the quillmark handoff' });
  refreshClosed(dbMod.sqlite, repoRoot);
  for (const who of ['default', undefined, '*', 'cedar', 'relic']) expect([who, await shownTo(who)]).toEqual([who, []]);
  expect(findClosed(dbMod.sqlite, repoRoot).rows).toEqual(['inbox_quillmark_0']);
  await reindex(undefined);
  for (const who of ['default', '*']) expect([who, await shownTo(who)]).toEqual([who, []]);
  expect(left()).toMatchObject({ handoffs: 1, unsure: 1 });
});

test('the move leaves it, with its bytes', () => {
  old(); move();
  expect([exists(HANDOFF), exists(LOST)]).toEqual([true, true]);
  expect(plan()).toMatchObject({ handoffs: [path.join(repoRoot, HANDOFF)], lostTraces: [LOST], unowned: 0 });
});

test('a new time on the file does not open it: a pull gives one. A name with a new date does', async () => {
  old(); refreshClosed(dbMod.sqlite, repoRoot);
  const later = new Date(Date.now() + 60_000), day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  for (const file of [HANDOFF, LOST]) fs.utimesSync(path.join(repoRoot, file), later, later);
  expect(left()).toMatchObject({ handoffs: 1, unsure: 1 });
  const open = HANDOFF.replace('2026-01-05', day);
  fs.renameSync(path.join(repoRoot, HANDOFF), path.join(repoRoot, open));
  refreshClosed(dbMod.sqlite, repoRoot);
  expect(left()).toMatchObject({ handoffs: 0, unsure: 1 });
  expect(await shownTo(undefined, [open])).toContain(`GET /api/inbox: ${open}`);
});

test('what default writes from now on is its own: handoff and trace finding', async () => {
  old(); refreshClosed(dbMod.sqlite, repoRoot);
  await Bun.sleep(5); // a file is dated in ms
  for (const name of ['oracle_handoff', 'POST /api/handoff', 'a trace learning']) {
    const { file } = await WRITERS[name]!('default', `harbour ${name.length}`);
    refreshClosed(dbMod.sqlite, repoRoot);
    expect([name, await READERS['oracle_read by path']!('default', file)]).toEqual([name, expect.stringContaining('harbour')]);
  }
});

test('the trace whose question the file repeats says whose it is, not any other that names it; a row a tool wrote does too', () => {
  old(); oldTrace('t', 'cedar', [LOST]);
  expect(plan().lostTraces).toEqual([LOST]);
  write(LOST, '---\ntitle: quillmark\ntrace_query: "question t"\n---\n\nthe quillmark finding, long enough to be a note\n');
  seed({ id: 'h', sourceFile: HANDOFF, createdBy: 'oracle_learn', content: '# quillmark\n\nthe quillmark handoff\n' });
  expect(plan()).toMatchObject({ handoffs: [], lostTraces: [] });
});

test('in the vault repo too, under the name a read of it has', () => {
  const file = 'github.com/acme/app/ψ/inbox/handoff/2026-01-05_old.md', at = path.join(vaultRoot, file);
  fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, 'quillmark');
  expect(plan(vaultRoot).handoffs).toEqual([at]);
  expect(findClosed(dbMod.sqlite, repoRoot, vaultRoot).files).toEqual({ [file]: '' });
});

test('no private space: nothing is closed', () => {
  old(); process.env.ORACLE_PRIVATE_SPACES = '';
  try { expect(findClosed(dbMod.sqlite, repoRoot)).toEqual({ rows: [], files: {} }); } finally { process.env.ORACLE_PRIVATE_SPACES = 'relic'; }
});
