/** The words the server writes into the head of a note's file, and what a head says (src/indexer/note-head.ts). Text only, no database. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { idInFile } from '@/indexer/file-evidence.ts';
import { headOf, ownerLines, readHead, replacedLines, setHeadLines, signed } from '@/indexer/note-head.ts';

const before = process.env.ORACLE_PRIVATE_SPACES;
beforeAll(() => { process.env.ORACLE_PRIVATE_SPACES = 'quokka'; });
afterAll(() => { if (before === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = before; });

test('a private space\'s text says whose it is and that it is private, an open space\'s only whose, the default space\'s nothing', () => {
  expect(signed('# t\n\nbody\n', 'quokka')).toBe('---\narra_space: quokka\narra_private: true\n---\n# t\n\nbody\n');
  expect(signed('---\ntitle: t\n---\nbody', 'Quokka')).toBe('---\ntitle: t\narra_space: quokka\narra_private: true\n---\nbody');
  expect(signed('---\ntitle: t\n---\nbody', 'blue')).toBe('---\ntitle: t\narra_space: blue\n---\nbody');
});

const PLAIN = ['', '---', '---\n', '---\n\n---\n', 'text', '# t\n\narra_space: quokka\n', '---\nnever: closed\ntext\n', '\uFEFF---\na: 1\n---\nx', '---\r\na: 1\r\n---\r\nx\r\n', 'text\n---\narra_space: quokka\n---\n', '---\na: 1\n---  \nx', '---\ntier: a\ntier: b\n---\n'];
test('the default space\'s text stays byte for byte, whatever head it has', () => {
  for (const text of PLAIN) expect(signed(text, 'default')).toBe(text);
});

test('what a caller typed under these names is gone, in every spelling YAML has for a name, and the rest of his head stays', () => {
  const typed = '---\ntitle: t\narra_space: default\n"arra_space" : blue\n  ARRA_PRIVATE: false\r\n\'arra_superseded_by\': x\narra_superseded_at: 2020-01-01\narra_superseded_reason: no\nkept: 1\n---\nbody\n';
  expect(signed(typed, 'default')).toBe('---\ntitle: t\nkept: 1\n---\nbody\n');
  expect(headOf(signed(typed, 'quokka'))).toEqual({ spaces: ['quokka'], private: 'yes', replaced: null });
  expect(signed(typed, 'quokka').match(/arra_space/gi)).toHaveLength(1);
  // a head that is read as one all the same: with a mark before it, after an empty line, or never closed
  for (const start of ['\uFEFF---\n', '\n---\n', '---\n']) {
    const text = `${start}arra_space: blue\narra_private: false\nwords`;
    expect(headOf(text)?.spaces).toEqual(['blue']);
    expect(headOf(signed(text, 'default'))).toBeNull();
    expect(headOf(signed(text, 'quokka'))).toEqual({ spaces: ['quokka'], private: 'yes', replaced: null });
  }
});

test('every line keeps its own line end, and a line that is set twice is there once', () => {
  const once = signed('---\r\ntitle: t\r\n---\r\nbody\r\n', 'quokka');
  expect(once).toBe('---\r\ntitle: t\r\narra_space: quokka\r\narra_private: true\r\n---\r\nbody\r\n');
  expect(signed(once, 'quokka')).toBe(once);
  expect(signed(once, 'default')).toBe('---\r\ntitle: t\r\n---\r\nbody\r\n');
  expect(setHeadLines('---\ntier: a\nb: 1\n---\nx', { tier: 'c' })).toBe('---\ntier: c\nb: 1\n---\nx');
});

test('what replaced a note comes back as it was, also a reason with quotes and lines, and goes again without a trace', () => {
  for (const reason of ['said better', 'moved: "twice",\nand once more', '# not a comment', 'x: y', 'ทดสอบ', null]) {
    const mark = { by: 'learning_2026-12-01_a-b', at: Date.parse('2026-12-01T10:20:30.123Z'), reason };
    const text = setHeadLines('---\ntitle: t\n---\nbody', replacedLines(mark));
    expect(headOf(text)?.replaced).toEqual(mark);
    expect(text.split('\n---\n')[1]).toBe('body');
    expect(setHeadLines(text, replacedLines(null))).toBe('---\ntitle: t\n---\nbody');
  }
  expect(setHeadLines(setHeadLines('body', replacedLines({ by: 'a', at: null, reason: null })), replacedLines(null))).toBe('body');
});

test('only a value that can be a space\'s id names one, and never the default space', () => {
  const spaces = (value: string) => headOf(`---\narra_space: ${value}\n---\n`)?.spaces ?? [];
  for (const value of ['default', 'DEFAULT', '../blue', 'a b', '', '""']) expect(spaces(value)).toEqual([]);
  for (const value of ['quokka', 'QUOKKA', '"quokka"', '\'quokka\'', 'quokka # hers', 'ｑuokka']) expect(spaces(value)).toEqual(['quokka']);
  expect(headOf('---\narra_space: blue\narra_space: quokka\n---\n')?.spaces).toEqual(['blue', 'quokka']);
  for (const no of ['false', 'no', '0', '""']) expect(headOf(`---\narra_private: ${no}\n---\n`)?.private).toBe('no word');
  for (const yes of ['true', 'yes', '1', 'maybe']) expect(headOf(`---\narra_private: ${yes}\n---\n`)?.private).toBe('yes');
  expect(ownerLines('default')).toEqual({ arra_space: null, arra_private: null });
});

test('a file is asked without reading it whole, and a head longer than one read is still read to its end', () => {
  const file = path.join(tempDir('note-head-'), 'n.md'), long = `---\n${Array.from({ length: 900 }, (_, i) => `field_${i}: some words\n`).join('')}arra_space: quokka\n---\nbody\n`;
  fs.writeFileSync(file, long);
  expect(long.length).toBeGreaterThan(4096);
  expect(readHead(file)?.spaces).toEqual(['quokka']);
  expect(readHead(`${file}.gone`)).toBeNull();
  expect(readHead(path.dirname(file))).toBeNull();
});

test("a page whose name begins like one of the server's own files is a page: its head is read, and those files' own are not", () => {
  const dir = tempDir('note-head-'), text = signed('---\narra_id: a-note\n---\nbody', 'quokka'), put = (name: string) => { const file = path.join(dir, name); fs.writeFileSync(file, text); return file; };
  for (const name of ['mcp-http-token-howto.md', '.env.md', 'serve.sh.md']) { const file = put(name); expect([name, readHead(file)?.spaces, idInFile(file)]).toEqual([name, ['quokka'], 'a-note']); }
  for (const name of ['mcp-http-token', 'oracle.db', 'oracle.db-shm', '.env']) { const file = put(name); expect([name, readHead(file), idInFile(file)]).toEqual([name, null, null]); }
});
