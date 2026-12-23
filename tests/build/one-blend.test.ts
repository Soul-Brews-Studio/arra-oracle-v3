// One blend for both search doors (#3521). HTTP and the oracle_search tool each had a formula of their own, so the same
// question gave two orders. This fails when a second formula appears in src/: the three places that put a keyword list and
// a meaning list together must take the blend from src/search/blend.ts, and its arithmetic may stand in that file only.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const sources = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? sources(`${dir}/${entry.name}`) : /\.tsx?$/.test(entry.name) ? [`${dir}/${entry.name}`] : []);

const BLEND = 'src/search/blend.ts';
/** What a blend of two lists looks like in code: a score times a weight beside one over a place, a bonus, a list weight. */
const MARKS: Array<[what: string, mark: RegExp]> = [
  ['a share of one over a place', /\/\s*\(\s*\(?(\w+\.)?(rank|index|place)(\s*\?\?\s*\w+\s*\))?\s*\+\s*1\s*\)/i],
  ['the old bonus for a note of both lists', /\*\s*1\.1\b|\+\s*0\.12\b/],
  ['a weight per list', /\b(fts|vector|keyword|meaning)Weight\s*[*=]/i],
  ['the old function', /\bcombineSearchResults\b/],
];

test('the three doors take the blend from one file', () => {
  for (const [file, call] of [['src/server/handlers.ts', 'blendRows('], ['src/routes/search/tenant-hybrid.ts', 'blendRows('], ['src/tools/search/helpers.ts', 'blend(']] as const) {
    const text = read(file);
    expect(text, file).toContain('search/blend.ts');
    expect(text, file).toContain(call);
  }
});

test('no file of src/ but the blend holds the arithmetic of a blend', () => {
  const found = sources('src').filter((file) => file !== BLEND)
    .flatMap((file) => MARKS.filter(([, mark]) => mark.test(read(file))).map(([what]) => `${file}: ${what}`));
  expect(found).toEqual([]);
});

test('the marks are alive: the blend itself and the two old formulas are found by them', () => {
  const hits = (text: string) => MARKS.filter(([, mark]) => mark.test(text)).length;
  expect(hits(read(BLEND))).toBeGreaterThan(0);
  expect(hits('return score * scoreWeight + (1 / (rank + 1)) * rankWeight;')).toBe(1);
  expect(hits('? ((ftsWeight * (result.ftsScore ?? 0)) + (vectorWeight * (result.vectorScore ?? 0))) * 1.1')).toBe(2);
  expect(hits('score: Math.min(1, (existing.score || 0) + vectorScore + 0.12),')).toBe(1);
});

test('one place says for how many words of a question the keyword index is asked', () => {
  const says = sources('src').filter((file) => /\btokenLimit\b|\bFTS_TOKEN_LIMIT\b|\bQUESTION_WORDS\b/.test(read(file)));
  expect(says).toEqual(['src/search/fts-query.ts']);
});

test('only the blend and the tool\'s rows call it', () => {
  const callers = sources('src').filter((file) => /\bblend(Rows)?\(/.test(read(file).replace(/^\s*(\/\/|\*).*$/gm, '')));
  expect(callers.sort()).toEqual(['src/routes/search/tenant-hybrid.ts', BLEND, 'src/server/handlers.ts', 'src/tools/search/helpers.ts']);
});
