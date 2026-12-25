// What an error leaves on the console (#3456): its name, code, known fixed text and place in src, never the words it quotes.
import { expect, test } from 'bun:test';
import { errorForLog, noteRef, pathForLog, withoutQuery } from '@/util/log-text.ts';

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

test('a request path names a note by its hash, whatever the spelling, and keeps the rest', () => {
  const ref = noteRef('learning_blue heron');
  expect(ref).toMatch(/^note:[0-9a-f]{12}$/);
  for (const [path, shown] of [
    ['/api/doc/learning_blue%20heron', `/api/doc/${ref}`], ['/api/v1/learn/learning_blue%20heron', `/api/v1/learn/${ref}`],
    ['/api/documents/a/provenance', `/api/documents/${noteRef('a')}/provenance`], ['/api/supersede/chain/a', `/api/supersede/chain/${noteRef('a')}`],
    ['/other/blue%20heron', `/other/${noteRef('blue heron')}`], ['/api/doc/%E0%A4%A', `/api/doc/${noteRef('%E0%A4%A')}`],
    [`/api/x/${'heron'.repeat(7)}`, `/api/x/${noteRef('heron'.repeat(7))}`],
    ['/api/v1/search', '/api/v1/search'], ['/api/traces/0b5b3a52-7a51-4a4e-9d0c-2f4be0a1c111/chain', '/api/traces/0b5b3a52-7a51-4a4e-9d0c-2f4be0a1c111/chain'],
  ] as const) expect(pathForLog(path)).toBe(shown);
});

test('a path part that only looks like a hashed note is hashed as well', () => {
  expect(pathForLog('/api/x/note:0123456789ab')).toBe('/api/x/note:0123456789ab');
  for (const part of [`note:${'made-up-words-'.repeat(4)}`, `note:${'0123456789ab'.repeat(4)}`]) expect(pathForLog(`/api/x/${part}`)).toMatch(/^\/api\/x\/note:[0-9a-f]{12}$/);
});
