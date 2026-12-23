// A door hands a question on with its acronyms spelled out behind it. `questionAsTyped` gives back what was typed, so nothing
// counts the appended words as the asker's own, and nothing spells a spelled-out question out again (#3521).
import { expect, test } from 'bun:test';
import { ACRONYM_EXPANSIONS, augmentQueryWithAcronyms, fullFormsOf, questionAsTyped } from '@/search/acronyms.ts';
import { questionTerms } from '@/search/blend.ts';
import { buildFtsMatchQuery } from '@/search/fts-query.ts';

const questions = [
  'plain words only', 'เรียก API ยังไง', 'first; second; CORS headers', 'what does the API and db do', '; CORS', 'CORS; ',
  ...ACRONYM_EXPANSIONS.flatMap((item) => [item.short, item.short.toLowerCase(), ...item.fullForms, ...(item.triggers ?? [])].map((form) => `the ${form} notes`)),
];

test('what was appended is taken off again, for every acronym, spelled-out form and trigger', () => {
  let spelledOut = 0;
  for (const typed of questions) {
    const question = augmentQueryWithAcronyms(typed);
    if (question !== typed) spelledOut++;
    expect(questionAsTyped(question), typed).toBe(typed);
    expect(questionAsTyped(typed), typed).toBe(typed);
  }
  expect(spelledOut).toBeGreaterThan(20);
});

test('the index is asked the same by a typed question and by one that came spelled out', () => {
  for (const typed of questions) {
    const once = buildFtsMatchQuery(typed, { augment: true });
    expect(buildFtsMatchQuery(augmentQueryWithAcronyms(typed), { augment: true }), typed).toBe(once);
    expect(buildFtsMatchQuery(augmentQueryWithAcronyms(typed), { augment: false }), typed).toBe(once);
  }
});

test('an acronym is one term, found by its short form or by a spelled-out one; other words and names stay themselves', () => {
  expect(questionTerms('CORS headers')).toEqual([
    { text: 'cors', name: false, match: '"cors" OR "Cross Origin Resource Sharing" OR "Access Control Allow Origin"' },
    { text: 'headers', name: false, match: '"headers"' },
  ]);
  expect(questionTerms('db')).toEqual([{ text: 'db', name: false, match: '"db" OR "Database"' }]);
  expect(questionTerms('VECTOR_URL')).toEqual([{ text: 'vector_url', name: true, match: '"vector url"' }]);
  expect(fullFormsOf('walnut')).toEqual([]);
});
