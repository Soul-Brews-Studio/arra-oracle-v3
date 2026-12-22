/** #3436: phrase holders and word-only notes come from two queries; pages of the joined list repeat and miss nothing. */
import { expect, test } from 'bun:test';
import { SPACE, SURFACES, putBoth, runWithTenant } from '@tests/_support/thai-search-kit.ts';
const { handleTenantSearch } = await import('@/routes/search/tenant-search.ts');

const QUESTION = 'ล้างแอร์ห้องนอน';
const long = 'แล้วก็ซื้อของเข้าบ้านอีกหลายอย่างตามรายการ ';
putBoth({
  ...Object.fromEntries([4, 8, 12].map((n) => [`exact${n}`, `จดไว้ว่าล้างแอร์ห้องนอน ${long.repeat(n)}`])),
  ...Object.fromEntries([0, 1, 2, 3, 4].map((n) => [`words${n}`, `นอน ห้อง แอร์ ล้าง ${long.repeat(n)}`])),
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`other${i}`, `บันทึกเรื่องสวนครัวลำดับ ${i}`])),
});
const ALL = ['exact4', 'exact8', 'exact12', 'words0', 'words1', 'words2', 'words3', 'words4'];

for (const [name, ask] of SURFACES) test(`${name}: pages of two are the whole list cut in two, with the same total`, async () => {
  expect((await ask(QUESTION, { limit: 20 })).ids).toEqual(ALL);
  const pages = [];
  for (const offset of [0, 2, 4, 6, 8]) pages.push(await ask(QUESTION, { limit: 2, offset }));
  expect(pages.map((page) => page.ids)).toEqual([ALL.slice(0, 2), ALL.slice(2, 4), ALL.slice(4, 6), ALL.slice(6), []]);
  expect(new Set(pages.map((page) => page.total))).toEqual(new Set([ALL.length]));
  const scores = pages.flatMap((page) => page.hits.map((hit) => hit.score));
  expect(scores).toEqual([...scores].sort((a, b) => b - a));
});

test('the space search pages itself when it is asked for an offset', () => {
  const at = (limit: number, offset: number) => runWithTenant(SPACE, () => handleTenantSearch(QUESTION, 'all', limit, offset))!;
  const whole = at(20, 0).results.map(({ id, score }) => ({ id, score }));
  expect(whole.map((hit) => hit.id)).toEqual(ALL.map((id) => `${SPACE}:${id}`));
  for (const size of [1, 2, 3, 5]) {
    const paged = [];
    for (let offset = 0; offset < ALL.length; offset += size) paged.push(...at(size, offset).results.map(({ id, score }) => ({ id, score })));
    expect(paged).toEqual(whole);
  }
  expect(at(2, 4).total).toBe(ALL.length);
});
