// A second file with all the words of an old private note is closed to everybody, however short the note is and wherever the file lies. The title over the words, which is
// their first line again, and the line below are a tool's: whoever copied only the words has the whole note.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { call, READERS } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, dbPath, move, read, repoRoot, root, runWithTenant, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, headersOf, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), EXPORT = path.join(root, 'docs/export'), PROJECT = 'github.com/acme/app', LEARNED = 'ψ/memory/learnings';
const SIZES = [63, 120, 240, 400, 600, 800, 900, 1000, 1200, 1700, 2300, 3500, 5448, 12_000];
const PARTS = ['zil', 'fre', 'kar', 'bam', 'gol', 'nus', 'tep', 'wir', 'hol', 'dra', 'qui', 'mes'];
/** So many letters of made-up words, no line twice and no two notes with a line in common. */
function words(mark: string, letters: number): string {
  const lines: string[] = [];
  let seed = [...mark].reduce((n, letter) => n * 31 + letter.charCodeAt(0), letters) % 65_521;
  const word = () => Array.from({ length: 3 }, () => { seed = (seed * 211 + 1663) % 65_521; return PARTS[seed % PARTS.length]; }).join('');
  while (lines.join('\n').length < letters) lines.push(`${mark} ${Array.from({ length: 7 }, word).join(' ')}`);
  return lines.join('\n').slice(0, letters).trim();
}
const KINDS: Record<string, (pattern: string) => Promise<string>> = {
  'learned with oracle_learn': (pattern) => learnIn('relic', pattern),
  'stored over REST': async (pattern) => (await call('POST', '/api/learn', { pattern }, headersOf('relic'))).body.id as string,
};
const FORMS: Record<string, (pattern: string, body: string) => string> = {
  words: (pattern) => `${pattern}\n`,
  head: (pattern) => `# ${pattern}\n`, // its first line made the title
  file: (_, body) => `${body}\n`,
  line: (_, body) => `${body}\n\nseen by me in the archive of last year\n`,
};
/** Notes that say a part of themselves again. The second time is not more of the note, neither in the copy nor in what the copy is measured against. */
const AGAIN: Record<string, (mark: string) => string> = {
  'a list of what its first line says': (mark) => `Water the ${mark} garden, feed the brown cat and lock the shed.\nWater the ${mark} garden\nfeed the brown cat\nlock the shed`,
  'a sum and its parts': (mark) => `Keys of ${mark}: red one, blue one, green one\nred one\nblue one\ngreen one\nall of them are in the tin box`,
  'a sentence said again': (mark) => `He said that the ${mark} gate opens with the brass key at night.\n\nthe ${mark} gate opens with the brass key at night\n\nI believe him.`,
  'headings out of its own text': (mark) => `# Plan ${mark}\n\nThe plan for the shed: roof first, then the door.\n\n## roof first\n\nNew tiles.\n\n## then the door\n\nPaint it.`,
  'Thai, words said again': (mark) => `คนเฝ้าท่าเรือ ${mark} จดน้ำลงไว้ทุกวันที่โรงสีเก่า\nจดน้ำลงไว้ทุกวัน\nโรงสีเก่า`,
};
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const PLACES: Record<string, { dir: string; row: (name: string) => string; run: () => Promise<unknown>; old?: boolean }> = {
  'the notes folder, which an older build read': { dir: path.join(repoRoot, LEARNED), row: (name) => `${LEARNED}/${name}`, run: () => reindex(), old: true },
  'the notes folder, which nobody has read yet': { dir: path.join(repoRoot, LEARNED), row: (name) => `${LEARNED}/${name}`, run: () => reindex() },
  'a project, which the row has in a column': { dir: path.join(ALL, PROJECT, LEARNED), row: (name) => `${LEARNED}/${name}`, run: () => runOn(path.join(ALL, PROJECT)) },
  'a project, which the row has in the path': { dir: path.join(ALL, PROJECT, LEARNED), row: (name) => `${PROJECT}/${LEARNED}/${name}`, run: () => runOn(ALL) },
  'a mined folder': { dir: EXPORT, row: (name) => `mine/export/${name}`, run: () => runWithTenant(undefined, () => mineFolder({ dir: EXPORT, dbPath })) },
};
const rows = (file: string) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(file) as Array<{ id: string }>).map(({ id }) => id);

beforeEach(() => { clear(); for (const dir of [ALL, EXPORT]) fs.rmSync(dir, { recursive: true, force: true }); write(`${LEARNED}/2026-12-01_bread.md`, 'a bread recipe\n'); });
afterAll(() => { for (const dir of [ALL, EXPORT]) fs.rmSync(dir, { recursive: true, force: true }); });

for (const [kind, learn] of Object.entries(KINDS)) for (const [where, place] of Object.entries(PLACES)) test(`copies in ${where} of notes ${kind}, from 63 letters to 12,000: none is open, through a count, runs and the move`, async () => {
  const copies: Array<{ what: string; mark: string; file: string }> = [];
  for (const [i, size] of SIZES.entries()) for (const [k, [form, make]] of Object.entries(FORMS).entries()) {
    const mark = `quolm${'abcdefghijklmnop'[i]}${'wxyz'[k]}ster`, pattern = words(mark, size), body = read(sourceOf(asBefore(await learn(pattern)))!).replace(/^---\n[\s\S]*?\n---\n/, '').trim();
    const name = `2026-12-21_kept-${i}-${form}.md`, file = path.join(place.dir, name);
    fs.mkdirSync(place.dir, { recursive: true }); fs.writeFileSync(file, make(pattern, body));
    copies.push({ what: `${size} letters, ${form}`, mark, file: place.row(name) });
  }
  for (const [i, [what, note]] of Object.entries(AGAIN).entries()) {
    const mark = `quolm${'abcdefghijklmnop'[i]}againster`, own = sourceOf(asBefore(await learn(note(mark))))!, name = where.startsWith('a project') ? path.basename(own) : `2026-12-21_again-${i}.md`; // in a project also under the note's own name
    fs.writeFileSync(path.join(place.dir, name), `${note(mark)}\n`); copies.push({ what, mark, file: place.row(name) });
  }
  if (place.old) { // it knew nothing of private spaces
    const list = process.env.ORACLE_PRIVATE_SPACES;
    delete process.env.ORACLE_PRIVATE_SPACES;
    try { await place.run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
    expect(copies.filter(({ file }) => !rows(file).length)).toEqual([]);
  }
  const open = async () => {
    const out: string[] = [];
    for (const { what, mark, file } of copies) {
      const ids = rows(file), shut = closedAmong(sqlite, ids);
      if (ids.some((id) => !shut.has(id)) || (await READERS['GET /api/file']!(undefined, file)).includes(mark)) out.push(what);
    }
    return out;
  };
  for (const next of [place.old ? countPrivateNotes : place.run, countPrivateNotes, place.run, () => reindex(), countPrivateNotes, () => move(), place.run, countPrivateNotes]) { await next(); expect(await open()).toEqual([]); }
  if (where.startsWith('a project')) expect(copies.filter(({ file }) => !rows(file).length)).toEqual([]); // that page is somebody's own file: closed, and never taken out
  for (const { mark, file } of [copies[0]!, copies[5]!, copies.at(-1)!]) expect(await shownTo(undefined, file, rows(file), mark)).toEqual([]);
}, 30_000); // four seconds each on a quiet machine

for (const [kind, learn] of Object.entries(KINDS)) test(`the title of a note ${kind} is cut in the middle of a sign: the words alone are the whole note all the same`, async () => {
  const pattern = `${'The high water of the harbour '.repeat(3).slice(0, 79)}\u{1F30A} stood at the third step`, file = `${LEARNED}/2026-12-21_kept.md`;
  asBefore(await learn(pattern)); write(file, `${pattern}\n`);
  await countPrivateNotes();
  expect(await READERS['GET /api/file']!(undefined, file)).not.toContain('third step');
});
