// What a term of a question is, and what the share makes of it (formula F, #3521; src/search/blend.ts).
import { expect, test } from 'bun:test';
import { MAX_TERMS, questionTerms, shareOf, termWeight } from '@/search/blend.ts';

const shown = (question: string) => questionTerms(question).map((term) => (term.name ? `[${term.text}]` : term.text));

test('a piece with a sign inside is ONE term, and its parts are not counted again', () => {
  expect(shown('where is worker-name set')).toEqual(['[worker-name]', 'where', 'is', 'set']);
  expect(shown('import/index and 30-overrides.json')).toEqual(['[import/index]', '[30-overrides.json]', 'and']);
  expect(shown('pane_pid user@host a:b')).toEqual(['[pane_pid]', '[user@host]', '[a:b]']);
});

test('a name is asked of the index as the phrase of its parts, a word as itself', () => {
  expect(questionTerms('30-overrides.json index').map((term) => term.match)).toEqual(['"30 overrides json"', '"index"']);
});

test('a name right against Thai letters ends where Thai begins', () => {
  expect(shown('worker-nameคืออะไร')).toEqual(['[worker-name]', 'คือ', 'อะไร']);
  expect(shown('ไฟล์import/indexอยู่ที่ไหน')[0]).toBe('[import/index]');
});

test('Thai vowel and tone marks are no signs: a Thai word is no name', () => {
  for (const question of ['น้ำตาลอยู่ที่ไหน', 'ผู้ใช้ตั้งค่าได้ที่ไหน', 'คืออะไร']) {
    expect(questionTerms(question).filter((term) => term.name)).toEqual([]);
    expect(questionTerms(question).length).toBeGreaterThan(1);
  }
});

test('an apostrophe makes no name, and signs at the ends are not inside', () => {
  expect(shown("what's this, don't")).toEqual(['what\'s', 'this', "don't"]);
  expect(shown('notes? (import/index) "worker-name".')).toEqual(['[import/index]', '[worker-name]', 'notes']);
  expect(shown('#3103')).toEqual(['3103']); // a sign in front is not inside: a plain word
  expect(shown('fix #3103-b')).toEqual(['[3103-b]', 'fix']);
});

test('a capital inside a word makes a name too, tested on the word as it is typed', () => {
  expect(shown('how do I use distillTrace')).toEqual(['[distilltrace]', 'how', 'do', 'use']);
  expect(shown('GitHub and LanceDB')).toEqual(['[github]', '[lancedb]', 'and']);
  expect(shown('the HTTP API of Studio')).toEqual(['the', 'http', 'api', 'of', 'studio']); // capitals only, or one in front: no name
  expect(shown('SessionStartใช้ทำอะไร')[0]).toBe('[sessionstart]');
  expect(shown('minFtsOverlap minftsoverlap')).toEqual(['[minftsoverlap]']); // the same term once, as the name
});

test('one letter says nothing; each term once; names stay when a long question is cut', () => {
  expect(shown('a b c')).toEqual([]);
  expect(shown('Heron heron HERON')).toEqual(['heron']);
  const long = `${Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')} last-name`;
  const terms = questionTerms(long);
  expect(terms.length).toBe(MAX_TERMS);
  expect(terms[0]).toMatchObject({ text: 'last-name', name: true });
});

// The worked examples of the formula as it was measured: 640 notes, and these counts of notes per term.
const NOTES = 640;
const COUNT: Record<string, number> = { 'worker-name': 1, worker: 40, name: 180, คือ: 60, อะไร: 12, is: 210, the: 330, clinic: 3, open: 45, on: 300, sunday: 0 };
const w = (term: string, name = false) => Math.log(1 + NOTES / (1 + (COUNT[term] ?? 0))) ** 2 * (name ? 10 : 1);
function share(question: string, note: string): number {
  const terms = questionTerms(question);
  const counts = { notes: NOTES, holding: (match: string) => COUNT[terms.find((term) => term.match === match)!.text] ?? 0 };
  return shareOf(terms, counts, (term) => ({ has: () => note.toLowerCase().includes(term.text) }))('note');
}

test('the five worked examples of the measured formula', () => {
  const name = 'worker-name คืออะไร', all = w('worker-name', true) + w('คือ') + w('อะไร');
  expect(share(name, 'Set worker-name in wrangler.toml before the first deploy.')).toBeCloseTo(w('worker-name', true) / all, 12);
  expect(share(name, 'The worker writes its name into the log.')).toBe(0); // the parts of a name are no terms
  expect(share(name, 'คลินิกคืออะไร')).toBeCloseTo((w('คือ') + w('อะไร')) / all, 12);
  const open = 'Is the clinic open on Sunday', whole = w('is') + w('the') + w('clinic') + w('open') + w('on') + w('sunday');
  expect(share(open, 'The door is open on both sides.')).toBeCloseTo((w('is') + w('the') + w('open') + w('on')) / whole, 12);
  expect(share(open, 'คลินิกเปิดวันอาทิตย์เฉพาะช่วงเช้า')).toBe(0);
  expect(share(name, 'Set worker-name in wrangler.toml before the first deploy.')).toBeGreaterThan(0.85);
  expect(share(open, 'The door is open on both sides.')).toBeLessThan(0.15);
});

test('a term that stands in no note weighs most and is not left out; a name weighs ten times', () => {
  expect(termWeight(640, 0, false)).toBeGreaterThan(termWeight(640, 1, false));
  expect(termWeight(640, 7, true)).toBeCloseTo(10 * termWeight(640, 7, false), 12);
  expect(share('sunday clinic', 'the clinic')).toBeCloseTo(w('clinic') / (w('clinic') + w('sunday')), 12);
});
