/**
 * #3436: the words are read best 100 first. Notes the request may not see (a hidden tier, or live notes when only superseded
 * ones are asked for) must not take those places, however well they match.
 */
import { expect, test } from 'bun:test';
import { SURFACES, control, hub, others, putAll } from '@tests/_support/thai-words-kit.ts';

const QUESTION = 'ล้างแอร์ห้องนอน';
const BEST = 'ล้าง แอร์ ห้อง';
const WEAK = `แอร์ ${'แล้วก็ซื้อของเข้าบ้านอีกหลายอย่างตามรายการ '.repeat(6)}`;
control.hits = [];
putAll({
  ...Object.fromEntries(Array.from({ length: 110 }, (_, i) => [`shelved${i}`, { text: BEST, tier: 'archive' }])),
  seen: WEAK,
  replaced: { text: WEAK, supersededBy: 'other1', supersededAt: 9 },
  // superseded and archived: still leads to its live successor
  moved: { text: BEST, tier: 'archive', supersededBy: 'other2', supersededAt: 9 },
  ...others(20),
});

for (const [name, ask] of Object.entries(SURFACES)) {
  test(`${name}: 110 archived notes that match better do not hide the note that may be seen`, async () => {
    const { ids } = await ask(QUESTION, { mode: 'fts', limit: 100 });
    for (const id of ['seen', 'other1', 'other2']) expect(ids).toContain(id);
    expect(ids.some((id) => id.includes('shelved'))).toBe(false);
  });
  test(`${name}: tier=superseded finds the superseded notes behind 110 live or archived ones`, async () => {
    const { ids } = await ask(QUESTION, { mode: 'fts', tier: 'superseded', limit: 100 });
    expect(ids.filter((id) => !id.includes(':')).toSorted()).toEqual(['moved', 'replaced']);
  });
}

test('hub: the same holds for the list of this machine', async () => {
  expect((await hub(`self:${QUESTION}`)).self.map((hit) => hit.id)).toContain('seen');
});
