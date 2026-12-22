// What an error leaves on the console (#3456): its name, code, known fixed text and place in src, never the words it quotes.
import { expect, test } from 'bun:test';
import { errorForLog, withoutQuery } from '@/util/log-text.ts';

const WORD = 'quillwort';
const parseError = () => { try { JSON.parse(`{"a": ${WORD}}`); } catch (e) { return e; } };

test('no error shape brings the words it quotes', () => {
  const lines = [`    at ${WORD} (/x/src/${WORD}.ts:1:1)`, 'second line'].join('\n');
  const wrapped = new Error(`${WORD}\n${lines}`);
  for (const error of [
    parseError(), new Error(`fts5: syntax error near "${WORD}"`), new Error(`no such column: ${WORD}`), `HTTP 422: {"input":"${WORD}"}`,
    new Error(`Search failed: UNIQUE constraint failed: ${WORD}.x`), wrapped, Object.assign(new Error('x'), { code: WORD }), Object.assign(new Error('x'), { name: `${WORD} said` }), WORD, undefined,
  ]) expect(errorForLog(error)).not.toContain(WORD);
});

test('what an operator needs stays', () => {
  expect(errorForLog(new Error('database is locked'))).toContain('database is locked');
  expect(errorForLog(new Error('UNIQUE constraint failed: oracle_documents.id'))).toContain('UNIQUE constraint failed: oracle_documents.id');
  expect(errorForLog(new Error('no such table: oracle_fts'))).toContain('no such table: oracle_fts');
  expect(errorForLog('HTTP 503: busy')).toBe('Error (HTTP 503; 14 chars)');
  expect(errorForLog(Object.assign(new Error('x'), { code: 'SQLITE_BUSY' }))).toContain('SQLITE_BUSY');
  const thrown = new TypeError('odd');
  thrown.stack = 'TypeError: odd\n    at f (/srv/node_modules/a.ts:1:1)\n    at g (/srv/src/tools/read.ts:12:7)';
  expect(errorForLog(thrown)).toBe('TypeError (3 chars) at src/tools/read.ts:12');
});

test('a URL is printed without its question', () => {
  expect(withoutQuery(`/api/search?q=${WORD}`)).toBe('/api/search');
  expect(withoutQuery(`http://localhost/x#${WORD}`)).toBe('http://localhost/x');
});
