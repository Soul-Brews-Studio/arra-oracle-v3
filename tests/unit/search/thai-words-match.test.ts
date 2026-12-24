/** #3436, #3455: which questions have words to append, and which words: none too common, none of one character, eight at most. */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { segmentThaiText } from '@/search/fts-text.ts';
import { buildFtsMatchQuery } from '@/search/fts-query.ts';
import { thaiWordsMatch } from '@/search/thai-words.ts';

const QUESTION = 'ทำไมใบมะเขือเทศถึงเหลือง';
const PHRASE = '"ทำไม ใบ มะเขือ เทศ ถึง เหลือง"';
const rare = () => false;
const first = (query: string) => buildFtsMatchQuery(query);
const match = (query: string, isCommon: (term: string) => boolean = rare) => thaiWordsMatch(query, isCommon, first(query));

test('one Thai run of several words, with or without marks around it, asks for every word but no one-character segment', () => {
  const words = '("ทำไม" OR "ใบ" OR "มะเขือ" OR "เทศ" OR "ถึง" OR "เหลือง")';
  for (const query of [QUESTION, ` ${QUESTION}? `, `"${QUESTION}"`, `<b>${QUESTION}</b>`]) expect(match(query)).toBe(`${words} NOT (${PHRASE})`);
  expect(match('อยู่ณบ้าน')).toBe('("อยู่" OR "บ้าน") NOT ("อยู่ ณ บ้าน")');
});

test('the words of every Thai run are asked for, beside English, a number or another run, and what the first search matched is left out', () => {
  expect(match('ร้าน coffee หยุดวันจันทร์')).toBe('("หยุด" OR "วัน" OR "จันทร์") NOT ("ร้าน" OR "coffee" OR "หยุด วัน จันทร์")');
  expect(match('ใบเหลือง วันจันทร์')).toBe('("ใบ" OR "เหลือง" OR "วัน" OR "จันทร์") NOT ("ใบ เหลือง" OR "วัน จันทร์")');
  expect(match('port8443ไม่ทำงาน')).toBe(`("ไม่" OR "ทำงาน") NOT (${first('port8443ไม่ทำงาน')})`);
});

test('no Thai run of several words has none, and the common test is not asked', () => {
  const never = () => { throw new Error('asked'); };
  for (const query of ['บัญชี', 'กรรไกร สนิม', 'nginx port', 'กรรไกร scissors', '', '???']) expect(match(query, never)).toBeNull();
});

test('a common word is left out; when every word is common there is nothing to add', () => {
  expect(match(QUESTION, (term) => ['ทำไม', 'ถึง'].includes(term))).toBe(`("ใบ" OR "มะเขือ" OR "เทศ" OR "เหลือง") NOT (${PHRASE})`);
  expect(match(QUESTION, () => true)).toBeNull();
});

test('a long run keeps its eight longest words in their order, and asks the common test no further than that', () => {
  const asked: string[] = [];
  const text = match('ทำไมใบมะเขือเทศถึงเหลืองเพราะรดน้ำมากเกินไปหรือว่าดินไม่ดี', (term) => { asked.push(term); return term === 'มะเขือ'; })!;
  const words = text.slice(1, text.indexOf(')')).split(' OR ');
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
    for (const query of ['"ปลูกผักสวนครัว"', 'ปลูกผักสวนครัว* ^', 'content:', '((ปลูกผักสวนครัว', '-ปลูกผักสวนครัว +', "'ปลูกผักสวนครัว;--", 'ปลูกผักสวนครัวๆ', '<b>ปลูกผักสวนครัว</b>', 'OR ปลูกผักสวนครัว NEAR(x)', 'zebra* "ปลูกผักสวนครัว']) {
      const text = match(query);
      if (query === 'content:') { expect(text).toBeNull(); continue; }
      expect(text!.replace(/"[^"]*"/g, 'T')).toMatch(/^\(T( OR T)*\) NOT \(T( OR T)*\)$/);
      expect(db.query('SELECT id FROM oracle_fts WHERE oracle_fts MATCH ? ORDER BY rank').all(text!)).toEqual([{ id: 'garden' }]);
    }
  } finally { db.close(); }
});
