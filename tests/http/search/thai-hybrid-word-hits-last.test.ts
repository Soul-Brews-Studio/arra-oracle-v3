/** #3436: in hybrid search a note that only shares words with a one-run Thai question never passes a meaning hit. */
import { expect, test } from 'bun:test';
import { SURFACES, control, putBoth } from './_thai-hybrid-fixture.ts';

const QUESTION = 'เครื่องเตือนควันดังต้องเปลี่ยนอะไร';
const HELD = 'ล้างแอร์ห้องนอน';
putBoth({
  battery: 'A smoke detector that chirps needs a new battery.',
  alarm: 'นาฬิกาปลุกต้องเปลี่ยนถ่าน',
  cat: 'แมวป่วยต้องไปหาหมอ',
  filler: 'ต้องเปลี่ยนอะไร',
  exact: `จดไว้ว่า${HELD}เมื่อวันเสาร์ ${'แล้วก็ซื้อของเข้าบ้านอีกหลายอย่างตามรายการ '.repeat(10)}`,
  scattered: 'นอน ห้อง แอร์ ล้าง',
  cooling: 'Cleaning the bedroom air conditioner, step by step.',
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`other${i}`, `บันทึกเรื่องสวนครัวลำดับ ${i}`])),
});
const ids = (hits: Array<{ id: string }>) => hits.map((hit) => hit.id);

for (const [name, ask] of SURFACES) {
  test(`${name}: the English answer stays first; word hits get no boost and come last`, async () => {
    control.hits = [['battery', 0.72], ['alarm', 0.41], ['cat', 0.30]];
    const hits = await ask(QUESTION);
    expect(ids(hits)).toEqual(['battery', 'alarm', 'cat', 'filler']);
    // what the meaning leg alone gives: the words changed no score
    const plain = name === 'mcp' ? [0.36, 0.205, 0.15] : [0.818, 0.4415, 0.3117];
    plain.forEach((score, i) => expect(hits[i].score).toBeCloseTo(score, 3));
    expect(hits[3].score).toBeLessThan(hits[2].score / 1.25);
  });

  test(`${name}: a phrase holder is fused with its own phrase score, so a closer meaning hit stays above it`, async () => {
    control.hits = [['cooling', 0.80]];
    const hits = await ask(HELD);
    expect(ids(hits)).toEqual(['cooling', 'exact', 'scattered']);
  });

  test(`${name}: with no meaning hits the keyword order stands`, async () => {
    control.hits = [];
    const hits = await ask(QUESTION);
    expect(ids(hits)[0]).toBe('filler');
    expect(hits[0].score).toBeGreaterThan(0.1); // its keyword score, not the lowered one
    expect(ids(hits)).toEqual(ids(await ask(QUESTION, 'fts')));
  });
}
