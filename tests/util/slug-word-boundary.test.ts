/** #3050: a truncated non-ASCII title ends on a word boundary, never mid-word. */
import { describe, expect, test } from 'bun:test';
import { slugifySnippet, slugifyTitle } from '../../src/util/slug.ts';

const THAI = 'ไม้บรรทัดที่ถูกตัดด้วยมีดเล่มเดียวกัน มองไม่เห็นรอยตัดของตัวเอง';

describe('word-boundary window for non-ASCII input', () => {
  test('Thai title with a space is cut at the space, not inside "มองไม่เห็น"', () => {
    expect(slugifyTitle(THAI, 40)).toBe('ไม้บรรทัดที่ถูกตัดด้วยมีดเล่มเดียวกัน');
  });

  test('Thai text with no spaces is cut between dictionary words', () => {
    const out = slugifyTitle('ทดสอบไทยล้วนไม่มีอังกฤษเลยสักคำเดียว', 20);
    expect([...'ทดสอบไทยล้วนไม่มีอังกฤษเลยสักคำเดียว'].length).toBeGreaterThan(20);
    expect('ทดสอบไทยล้วนไม่มีอังกฤษเลยสักคำเดียว'.startsWith(out)).toBe(true);
    const segs = [...new Intl.Segmenter('th', { granularity: 'word' }).segment('ทดสอบไทยล้วนไม่มีอังกฤษเลยสักคำเดียว')].map((s) => s.segment);
    let acc = '';
    const ends = new Set(segs.map((s) => (acc += s).length));
    expect(ends.has(out.length)).toBe(true);
  });

  test('slugifySnippet applies the same rule', () => {
    expect(slugifySnippet(THAI, 40)).toBe('ไม้บรรทัดที่ถูกตัดด้วยมีดเล่มเดียวกัน');
  });

  test('a first word longer than the window falls back to the raw cut, never empty', () => {
    expect(slugifyTitle('ภาษาไทยภาษาไทยภาษาไทย', 3).length).toBeGreaterThan(0);
  });

  test('ASCII output is unchanged: still cut at the window', () => {
    expect(slugifyTitle('A checker that returns empty when it breaks is a checker that does not exist at all', 50))
      .toBe('a-checker-that-returns-empty-when-it-breaks-is-a-c');
  });

  test('an untruncated non-ASCII title is untouched', () => {
    expect(slugifyTitle('ทดสอบ fallback ไทยล้วน', 50)).toBe('ทดสอบ-fallback-ไทยล้วน');
  });
});
