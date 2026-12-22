/** #3436: which questions have words to append, and which words: none too common, none of one character, eight at most. */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { segmentThaiText } from '@/search/fts-text.ts';
import { soleThaiPhrase, thaiWordsMatch } from '@/search/thai-words.ts';

const QUESTION = 'ทำไมใบมะเขือเทศถึงเหลือง';
const PHRASE = '"ทำไม ใบ มะเขือ เทศ ถึง เหลือง"';
const rare = () => false;

test('one Thai run of several words is a phrase, with or without marks around it', () => {
  for (const query of [QUESTION, ` ${QUESTION}? `, `"${QUESTION}"`, `<b>${QUESTION}</b>`]) expect(soleThaiPhrase(query)).toBe(PHRASE);
});

test('anything beside the run, a single word or no Thai has none', () => {
  for (const query of [`nginx ${QUESTION}`, `${QUESTION} 8443`, `${QUESTION}nginx`, `${QUESTION} ไม่ทำงาน`, 'บัญชี', 'nginx port', '', '???']) {
    expect(thaiWordsMatch(query, rare)).toBeNull();
  }
});

test('every word is asked for, but not a one-character segment, and the notes with the whole phrase are left to the first search', () => {
  expect(thaiWordsMatch(QUESTION, rare)).toBe(`("ทำไม" OR "ใบ" OR "มะเขือ" OR "เทศ" OR "ถึง" OR "เหลือง") NOT ${PHRASE}`);
  expect(thaiWordsMatch('อยู่ณบ้าน', rare)).toBe('("อยู่" OR "บ้าน") NOT "อยู่ ณ บ้าน"');
});

test('a common word is left out; when every word is common there is nothing to add', () => {
  expect(thaiWordsMatch(QUESTION, (term) => ['ทำไม', 'ถึง'].includes(term))).toBe(`("ใบ" OR "มะเขือ" OR "เทศ" OR "เหลือง") NOT ${PHRASE}`);
  expect(thaiWordsMatch(QUESTION, () => true)).toBeNull();
});

test('a long run keeps its eight longest words in their order, and asks the common test no further than that', () => {
  const asked: string[] = [];
  const match = thaiWordsMatch('ทำไมใบมะเขือเทศถึงเหลืองเพราะรดน้ำมากเกินไปหรือว่าดินไม่ดี', (term) => { asked.push(term); return term === 'มะเขือ'; })!;
  const words = match.slice(1, match.indexOf(')')).split(' OR ');
  expect(words).toHaveLength(8);
  expect(words).toContain('"เหลือง"');
  expect(words).not.toContain('"มะเขือ"');
  expect(asked).toHaveLength(9);
});

test('FTS5 operators and punctuation around Thai stay plain words, and the query runs', () => {
  const db = new Database(':memory:');
  try {
    db.run("CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts, tokenize='porter unicode61')");
    db.run('INSERT INTO oracle_fts VALUES (?, ?, ?)', ['garden', segmentThaiText('สวนครัวหลังบ้านปลูกมะเขือ'), '']);
    for (const query of ['"ปลูกผักสวนครัว"', 'ปลูกผักสวนครัว* ^', 'content:', '((ปลูกผักสวนครัว', '-ปลูกผักสวนครัว +', "'ปลูกผักสวนครัว;--", 'ปลูกผักสวนครัวๆ', '<b>ปลูกผักสวนครัว</b>']) {
      const match = thaiWordsMatch(query, rare);
      if (query === 'content:') { expect(match).toBeNull(); continue; }
      expect(match!.replace(/"[^"]*"/g, 'T')).toMatch(/^\(T( OR T)*\) NOT T$/);
      expect(db.query('SELECT id FROM oracle_fts WHERE oracle_fts MATCH ? ORDER BY rank').all(match!)).toEqual([{ id: 'garden' }]);
    }
  } finally { db.close(); }
});
