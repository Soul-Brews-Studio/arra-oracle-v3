// `arra mine <folder>` stores a file under a name without its ψ (`mine/<folder>/…`), so no list of files knows its row. It asks before it stores: a file of the notes folder that is
// closed gets no row, whichever folder it is started on; and a page elsewhere with the words of a private note is closed before its rows are there, as in an index run.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, dbPath, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn } from '@tests/_support/space-notes-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { mineFolder } from '@/indexer/mine.ts';

const { sqlite } = dbMod, QUAY = path.join(root, 'quay-pages');
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`).join('\n');
const HANDOFF = 'ψ/inbox/handoff/2026-01-05_10-30_lantern.md', FINDING = 'ψ/memory/learnings/2026-01-12_trace-the-tide.md', PAGE = 'ψ/memory/learnings/2026-12-01_bread.md';
const mined = () => (sqlite.query("SELECT d.id, d.source_file AS file, f.content AS words FROM oracle_documents d JOIN oracle_fts f ON f.id = d.id WHERE d.created_by = 'mine' ORDER BY d.id").all() as Array<{ id: string; file: string; words: string }>);
const minedWith = (word: string) => mined().filter(({ words }) => words.includes(word)).map(({ id }) => id);
const put = (name: string, text: string) => { fs.mkdirSync(QUAY, { recursive: true }); fs.writeFileSync(path.join(QUAY, name), `${text}\n`); };

beforeEach(() => { clear(); fs.rmSync(QUAY, { recursive: true, force: true }); write(PAGE, `# Bread\n\n${lines('bread', 3)}\n`); });
afterAll(() => fs.rmSync(QUAY, { recursive: true, force: true }));

for (const dir of ['', 'ψ', 'ψ/inbox', 'ψ/memory/learnings']) test(`an old hand-off and a finding that name nobody get no row from mine on ${dir || 'the folder that holds ψ'}`, async () => {
  write(HANDOFF, `# Hand-off\n\n${lines('lantern', 3)}\n`); write(FINDING, `# Finding\n\n${lines('kelp', 3)}\n`);
  refreshClosed(sqlite, repoRoot);
  expect([...closedFiles(sqlite, [HANDOFF, FINDING, PAGE], 'default')].sort()).toEqual([HANDOFF, FINDING].sort());
  for (let run = 0; run < 2; run += 1) {
    await mineFolder({ dir: path.join(repoRoot, dir), dbPath });
    expect([minedWith('lantern'), minedWith('kelp'), minedWith('bread').length > 0]).toEqual([[], [], dir !== 'ψ/inbox']);
  }
});

test('a row an earlier run of mine made of a file that is closed now goes, and the page beside it stays', async () => {
  const list = process.env.ORACLE_PRIVATE_SPACES;
  write(HANDOFF, `# Hand-off\n\n${lines('lantern', 3)}\n`);
  delete process.env.ORACLE_PRIVATE_SPACES; // an older build
  try { await mineFolder({ dir: repoRoot, dbPath }); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
  const ids = minedWith('lantern');
  expect([ids.length, minedWith('bread').length]).toEqual([1, 1]);
  await mineFolder({ dir: repoRoot, dbPath });
  expect([minedWith('lantern').length, minedWith('bread').length, closedAmong(sqlite, ids).size]).toEqual([0, 1, 1]); // nobody finds its vector either
});

test('a page of another folder with a private note in it: its rows are closed when they are stored, and open again when the lines of the note are out', async () => {
  asBefore(await learnIn('relic', lines('harbour', 20)));
  put('tides.md', `# My tides\n\n${lines('harbour', 20)}\n\n## Mine\n\n${lines('garden', 4)}`); put('orchard.md', `# Trees\n\n${lines('orchard', 4)}`);
  refreshClosed(sqlite, repoRoot);
  sqlite.exec(`CREATE TABLE zz_stored (id TEXT, closed INTEGER);
    CREATE TRIGGER zz_look AFTER INSERT ON oracle_documents BEGIN INSERT INTO zz_stored SELECT NEW.id, COALESCE((SELECT instr(value, '"' || NEW.id || '"') > 0 FROM settings WHERE key = 'private_closed_notes'), 0); END`);
  try {
    await mineFolder({ dir: QUAY, dbPath });
    const stored = sqlite.query('SELECT id, closed FROM zz_stored ORDER BY id').all() as Array<{ id: string; closed: number }>, tides = mined().filter(({ file }) => file.endsWith('tides.md')).map(({ id }) => id);
    expect(tides.length).toBeGreaterThan(1);
    expect(stored.filter(({ closed }) => closed).map(({ id }) => id)).toEqual(tides);
    expect(stored.length).toBeGreaterThan(tides.length);
    expect([closedAmong(sqlite, tides).size, await shownTo(undefined, 'mine/quay-pages/tides.md', tides, 'harbour'), closedAmong(sqlite, minedWith('orchard')).size]).toEqual([tides.length, [], 0]);
  } finally { sqlite.exec('DROP TRIGGER zz_look; DROP TABLE zz_stored'); }
  put('tides.md', `# My tides\n\n## Mine\n\n${lines('garden', 4)}`);
  await mineFolder({ dir: QUAY, dbPath });
  expect([minedWith('harbour'), minedWith('garden').length > 0, closedAmong(sqlite, minedWith('garden')).size]).toEqual([[], true, 0]);
});
