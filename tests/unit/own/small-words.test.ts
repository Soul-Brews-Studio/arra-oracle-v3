/** Which words of a question say what is asked, and when a note says that something changed. */
import { describe, expect, test } from 'bun:test';
import { bigWords, saysChanged, wordStems } from '@/own/small-words.ts';

describe('the words that say what is asked', () => {
  test('without the small ones, in English and in Thai', () => {
    expect(bigWords("Where is my mother's spare key?")).toEqual(['mother', 'spare', 'key']);
    expect(bigWords('กุญแจสำรองบ้านอยู่กับใคร')).toEqual(['กุญแจ', 'สำรอง', 'บ้าน']);
  });
  test('a single digit counts, a single letter does not', () => expect(bigWords('room 1, plan b')).toEqual(['room', '1', 'plan']));
  test('price, prices and priced are one word', () => expect(wordStems('price prices priced').size).toBe(1));
  test('bus and bush are two', () => expect(wordStems('bus bush').size).toBe(2));
});

describe('a note says that something changed', () => {
  const changed = ['The rent goes up to 9,000 from August', 'We moved the meeting', 'She paid me the money back', 'no longer',
    'ย้ายประชุมไปวันพุธ', 'โอนคืนครบแล้ว'];
  const plain = ['The rent is 8,000', 'the news of the day', 'He comes from Mayfield', 'กุญแจอยู่กับป้าหมวย'];
  test.each(changed)('%s', (text) => expect(saysChanged(text)).toBe(true));
  test.each(plain)('and this one does not: %s', (text) => expect(saysChanged(text)).toBe(false));
});
