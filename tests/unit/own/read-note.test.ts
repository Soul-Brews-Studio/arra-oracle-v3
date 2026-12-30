/** The words in the bytes of a file: which alphabet is taken, what is guessed, and when a file holds no words. */
import { describe, expect, test } from 'bun:test';
import { wordsIn } from '@/own/read-note.ts';

const bytes = (...parts: Array<string | number[]>) => Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part) : Buffer.from(part))));

describe('words', () => {
  test('one spelling for accents and line ends', () => {
    expect(wordsIn(bytes('café'.normalize('NFD'), '\r\nand\rmore\n'))).toEqual({ text: 'café\nand\nmore' });
  });
  test('a few broken letters in a text that is UTF-8 do not make it another alphabet', () => {
    const { text, guessed } = wordsIn(bytes('ร้านตัดผมปิดวันพุธ', [0xff], ' และวันศุกร์')) as { text: string; guessed?: string };
    expect(text).toContain('ร้านตัดผมปิดวันพุธ');
    expect(guessed).toBeUndefined();
  });
  test('one byte for a letter: western when they stand alone, Thai when they stand together', () => {
    expect(wordsIn(Buffer.from('Müller fährt über die Brücke', 'latin1'))).toEqual({ text: 'Müller fährt über die Brücke', guessed: 'western' });
    expect(wordsIn(bytes([0xb7, 0xd0, 0xe0, 0xc5]))).toEqual({ text: 'ทะเล', guessed: 'Thai' });
  });
  test('UTF-16 without a mark, Thai too', () => {
    expect(wordsIn(Buffer.from('The old bakery sells bread.', 'utf16le'))).toEqual({ text: 'The old bakery sells bread.' });
    expect(wordsIn(Buffer.from('ทะเลสงบ', 'utf16le'))).toEqual({ text: 'ทะเลสงบ' });
  });
});

describe('no words', () => {
  const files = {
    empty: [bytes(), bytes(' \n\t\r\n'), bytes([0xef, 0xbb, 0xbf])],
    'no text': [bytes('\x89PNG\r\n', [0, 0, 0, 13]), bytes([1, 2, 3, 4, 5, 6]), Buffer.alloc(100)],
  };
  for (const [why, all] of Object.entries(files)) test(why, () => { for (const one of all) expect(wordsIn(one)).toEqual({ why: why as 'empty' }); });
});
