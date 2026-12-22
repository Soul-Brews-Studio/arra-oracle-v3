/** #3436: the phrase-first query is a second read of the index, so it needs every filter of the first: space, type, as-of. */
import { expect, test } from 'bun:test';
import { SPACE, SURFACES, put } from '@tests/_support/thai-search-kit.ts';

const QUESTION = 'ล้างแอร์ห้องนอน';
const EXACT = 'วันเสาร์ล้างแอร์ห้องนอน';
const LATER = Date.parse('2030-01-01');
for (const [prefix, tenant] of [['', 'default'], [`${SPACE}:`, SPACE]]) {
  put(`${prefix}exact`, EXACT, tenant);
  put(`${prefix}words`, 'นอน ห้อง แอร์ ล้าง', tenant);
  put(`${prefix}retro`, EXACT, tenant, { type: 'retro' });
  put(`${prefix}later`, EXACT, tenant, { validTime: LATER });
}
put('other-space:exact', EXACT, 'other-space');
for (let i = 0; i < 10; i++) put(`other${i}`, `บันทึกเรื่องสวนครัวลำดับ ${i}`);

for (const [name, ask] of SURFACES) {
  test(`${name}: another space's exact phrase never comes back`, async () => {
    const { ids, total } = await ask(QUESTION);
    expect(ids.toSorted()).toEqual(['exact', 'later', 'retro', 'words']); // the kit strips only its own space's prefix
    expect(ids.at(-1)).toBe('words');
    expect(total).toBe(4);
  });
  test(`${name}: a type filter holds for the phrase query`, async () => {
    expect((await ask(QUESTION, { type: 'retro' })).ids).toEqual(['retro']);
  });
  test(`${name}: an as-of date holds for the phrase query`, async () => {
    const { ids } = await ask(QUESTION, { asOf: '2026-01-01' });
    expect(ids.toSorted()).toEqual(['exact', 'retro', 'words']);
  });
}
