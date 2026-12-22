/** #3436: which questions count as one Thai run, and how the phrase holders are joined in front of the wide list. */
import { expect, test } from 'bun:test';
import { buildFtsMatchQuery } from '@/search/fts-query.ts';
import { soleThaiPhrase } from '@/search/fts-text.ts';
import { thaiPhraseFirst } from '@/search/thai-phrase-first.ts';

const QUESTION = 'ล้างแอร์ห้องนอน';
const PHRASE = '"ล้าง แอร์ ห้อง นอน"';
const MATCH = buildFtsMatchQuery(QUESTION);

test('one Thai run of several words is a phrase, with or without marks around it', () => {
  for (const query of [QUESTION, ` ${QUESTION}? `, `"${QUESTION}"`, `<b>${QUESTION}</b>`]) expect(soleThaiPhrase(query)).toBe(PHRASE);
});

test('anything beside the run, a single word or no Thai is not', () => {
  for (const query of [`nginx ${QUESTION}`, `${QUESTION} 8443`, `${QUESTION}nginx`, `${QUESTION} ไม่ทำงาน`, `${QUESTION} ${QUESTION}`, 'บัญชี', 'nginx port', '', '???']) {
    expect(soleThaiPhrase(query)).toBeNull();
  }
});

type Row = { id: string; rank: number };
const LISTS: Record<string, Row[]> = {
  [PHRASE]: [{ id: 'long', rank: -2 }, { id: 'longer', rank: -1 }],
  [MATCH]: [{ id: 'short', rank: -9 }, { id: 'long', rank: -4 }, { id: 'brief', rank: -3 }, { id: 'longer', rank: -2 }],
};
function ask(query: string, match: string, limit: number, offset: number) {
  const calls: Array<[string, number, number]> = [];
  const rows = thaiPhraseFirst(query, match, limit, offset, 'rank', (m, n, skip) => {
    calls.push([m, n, skip]);
    return LISTS[m]?.slice(skip, skip + n) ?? [];
  });
  return { rows, calls };
}

test('holders come first, each note once, and every rank fits the order', () => {
  const rows = ask(QUESTION, MATCH, 10, 0).rows;
  expect(JSON.parse(JSON.stringify(rows))).toEqual([ // as an answer shows them: without the marks below
    { id: 'long', rank: -11 }, { id: 'longer', rank: -10 }, { id: 'short', rank: -9 }, { id: 'brief', rank: -3 },
  ]);
  const own = rows.map((row) => Object.getOwnPropertySymbols(row).map((key) => (row as never)[key]));
  expect(own).toEqual([[-2], [-1], [null], [null]]); // the phrase's own rank, or null for a words-only note
});

test('every page is a cut of that one list, ranks included', () => {
  const whole = ask(QUESTION, MATCH, 10, 0).rows;
  for (const limit of [1, 2, 3]) for (const offset of [0, 1, 2, 3, 4]) {
    expect(ask(QUESTION, MATCH, limit, offset).rows).toEqual(whole.slice(offset, offset + limit));
  }
});

test('any other question, or a phrase with no words beside it, is one plain query with the limit and offset given', () => {
  expect(ask(`nginx ${QUESTION}`, MATCH, 2, 1).calls).toEqual([[MATCH, 2, 1]]);
  expect(ask(QUESTION, PHRASE, 2, 1).calls).toEqual([[PHRASE, 2, 1]]);
});
