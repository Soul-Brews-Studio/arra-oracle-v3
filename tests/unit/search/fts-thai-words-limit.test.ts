/** #3436: which Thai words go into the query: none that say nothing, none too common, and only as many as fit. */
import { expect, test } from 'bun:test';
import { buildFtsMatchQuery } from '@/search/fts-query.ts';
import { buildTenantFtsQuery } from '@/search/query.ts';

const QUESTION = 'ทำไมใบมะเขือเทศถึงเหลือง';
const PHRASE = '"ทำไม ใบ มะเขือ เทศ ถึง เหลือง"';

test('each word is ORed in beside the phrase; a one-character segment is not', () => {
  expect(buildFtsMatchQuery(QUESTION)).toBe(`${PHRASE} OR "ทำไม" OR "ใบ" OR "มะเขือ" OR "เทศ" OR "ถึง" OR "เหลือง"`);
  expect(buildFtsMatchQuery('อยู่ณบ้าน')).toBe('"อยู่ ณ บ้าน" OR "อยู่" OR "บ้าน"');
});

test('at the term limit the phrase stays and the longest words fill the rest, in their order', () => {
  expect(buildFtsMatchQuery(QUESTION, { tokenLimit: 4 })).toBe(`${PHRASE} OR "ทำไม" OR "มะเขือ" OR "เหลือง"`);
  expect(buildFtsMatchQuery(QUESTION, { tokenLimit: 1 })).toBe(PHRASE);
});

test('a common word leaves the query before the limit is spent, also in tenant search', () => {
  const isCommon = (term: string) => ['ทำไม', 'ถึง'].includes(term);
  expect(buildFtsMatchQuery(QUESTION, { isCommon, tokenLimit: 4 })).toBe(`${PHRASE} OR "มะเขือ" OR "เทศ" OR "เหลือง"`);
  expect(buildTenantFtsQuery(QUESTION, isCommon)).toBe(`${PHRASE} OR "ใบ" OR "มะเขือ" OR "เทศ" OR "เหลือง"`);
});

test('when every word is common only the phrase is searched: the query never gets wider than it was', () => {
  const isCommon = (term: string) => !term.includes(' ');
  expect(buildFtsMatchQuery(QUESTION, { isCommon })).toBe(PHRASE);
});

test('a question that only contains a Thai run is built as before: no words, and no common Thai term dropped', () => {
  const isCommon = () => true;
  expect(buildFtsMatchQuery('nginx port 8443 ไม่ทำงาน')).toBe('"nginx" OR "port" OR "8443" OR "ไม่ ทำงาน"');
  expect(buildFtsMatchQuery('ตู้ปลา ต้องทำอย่างไร')).toBe('"ตู้ ปลา" OR "ต้อง ทำ อย่างไร"');
  expect(buildTenantFtsQuery('ทำไม nginx', isCommon)).toBe('"ทำไม" OR "nginx"');
});
