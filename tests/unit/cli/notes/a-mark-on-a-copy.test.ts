// An index run leaves the rows an edit replaced, and they count by themselves: they hold the words of a page a second time. Any other mark on a row says nothing of its
// file. A page with a whole private note in two rows, of which its owner replaced one by another page, or of which one is a duplicate, has the whole note still.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, move, repoRoot, root, runWithTenant, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { REINDEX_REASON } from '@/indexer/reasons.ts';
import { runOracleReindex } from '@/indexer/runner.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/app', NAME = 'ψ/memory/learnings/2026-12-20_page.md';
const lines = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `Line ${from + i} of the harbour page tells how the tide of day ${from + i} was, and the keeper wrote it down with care.`);
const PAGE = `# A page\n\n## One\n\n${lines(0, 6).join('\n')}\n\n## Two\n\n${lines(6, 12).join('\n')}\n`;
const PLACES = {
  'the notes folder': { file: path.join(repoRoot, NAME), run: () => reindex() },
  'a project folder': { file: path.join(ALL, PROJECT, NAME), run: () => runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(ALL, PROJECT), append: true, backup: false })) },
};
const rows = () => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(NAME) as Array<{ id: string }>).map(({ id }) => id);
const mark = (id: string, reason: string) => sqlite.query("UPDATE oracle_documents SET superseded_by = 'learning_2026-12-01_bread', superseded_at = ?, superseded_reason = ? WHERE id = ?").run(Date.now(), reason, id);

beforeEach(async () => {
  clear(); fs.rmSync(ALL, { recursive: true, force: true });
  write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n');
  asBefore(await learnIn('relic', lines(0, 12).join('\n')));
});
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

for (const [where, place] of Object.entries(PLACES)) for (const [what, reason] of [['its owner replaced one', 'the bread page says it better'], ['one is marked as a duplicate', DUP_REASON]] as const)
  test(`a page in ${where} with a whole private note in two rows, and ${what}: both stay closed and counted, through runs and the move`, async () => {
    const list = process.env.ORACLE_PRIVATE_SPACES;
    delete process.env.ORACLE_PRIVATE_SPACES; // an older build read it
    fs.mkdirSync(path.dirname(place.file), { recursive: true }); fs.writeFileSync(place.file, PAGE);
    try { await place.run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
    const made = rows();
    expect(made).toHaveLength(2);
    for (const one of made) {
      for (const id of made) mark(id, reason);
      sqlite.query('UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL WHERE id = ?').run(one);
      for (const next of [() => {}, () => reindex(), place.run, () => move()]) {
        await next(); refreshClosed(sqlite, repoRoot);
        const { unsure, quotes } = countPrivateLeft(sqlite, repoRoot);
        expect([rows(), [...closedAmong(sqlite, made)].sort(), unsure > 0, quotes, await shownTo(undefined, NAME, made, 'harbour')]).toEqual([made, made, true, 0, []]);
      }
    }
  });

test('the row an edit replaced does not count with those the page has now: half of the note is a quote', async () => {
  write(NAME, PAGE.split('\n## Two')[0]!); await reindex();
  const [now] = rows(), gone = 'learning_2026-12-20_page_9';
  sqlite.query('INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) SELECT ?, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by FROM oracle_documents WHERE id = ?').run(gone, now!);
  sqlite.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(gone, lines(6, 12).join('\n'), ''); mark(gone, REINDEX_REASON);
  refreshClosed(sqlite, repoRoot);
  expect([rows(), closedAmong(sqlite, [now!, gone]).size]).toEqual([[now!, gone].sort(), 0]);
});
