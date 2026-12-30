// Two texts with 39 characters in a row in common always have a mark in common, wherever they are cut.
import { expect, test } from 'bun:test';
import { anchorsOf } from '@/indexer/text-anchors.ts';

const thai = 'เรือข้ามฟากออกจากท่าตอนเช้ามืดและกลับมาก่อนฝนตกเพราะคนเฝ้าประภาคารบอกไว้เมื่อวานนี้ว่าลมจะแรง';
const latin = 'theferryleavesthepieratdawnandcomesbackbeforetherainbecausethekeeperofthelighthousesaidso';
const share = (a: string, b: string) => { const other = anchorsOf(b); return [...anchorsOf(a)].some((mark) => other.has(mark)); };

test.each([['latin', latin], ['thai', thai]])('%s: every cut of 39 characters, also with other words around it', (_name, text) => {
  for (let i = 0; i + 39 <= text.length; i += 1) expect([i, share(text, `0123456789${text.slice(i, i + 39)}abcdef`)]).toEqual([i, true]);
});
test('texts with nothing in common have none, and a short text has none', () => {
  expect(share(latin, thai)).toBe(false);
  expect(anchorsOf('short').size).toBe(0);
  expect(anchorsOf(latin).size).toBeLessThan(latin.length / 3);
});
