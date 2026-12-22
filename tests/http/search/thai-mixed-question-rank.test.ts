/**
 * #3436: a question that only CONTAINS a Thai run keeps the order it had. Notes that say no more than the filler
 * ("does not work", "what to do") must not pass the note about the thing asked for: neither through a bonus for the
 * filler phrase, nor through its words counted beside it.
 */
import { expect, test } from 'bun:test';
import { SURFACES, putBoth } from '@tests/_support/thai-search-kit.ts';

putBoth({
  nginx: 'nginx บอกว่า port 8443 ซ้ำกับบริการอื่น เกิด conflict ตอน reload แก้ด้วยการย้ายไปใช้ port ใหม่',
  scissors: 'กรรไกรขึ้นสนิม แช่น้ำส้มสายชูแล้วขัด',
  oven: 'เตาอบไม่ทำงาน ต้องเปลี่ยนฟิวส์',
  fan: 'พัดลมไม่ทำงาน',
  lamp: 'โคมไฟไม่ทำงาน ไม่ทำงานเลย',
  blackout: 'ถ้าไฟดับต้องทำอย่างไร',
  rain: 'ฝนตกต้องทำอย่างไร ให้เก็บผ้า',
  ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`other${i}`, `บันทึกเรื่องสวนครัวลำดับ ${i}`])),
});

const QUESTIONS = [
  ['nginx port 8443 ไม่ทำงาน', 'nginx'],
  ['nginx reload conflict ต้องทำอย่างไร', 'nginx'],
  ['กรรไกร สนิม ไม่ทำงาน', 'scissors'],
  ['กรรไกร สนิม ต้องทำอย่างไร', 'scissors'],
] as const;

for (const [name, ask] of SURFACES) for (const [question, answer] of QUESTIONS) test(`${name}: "${question}" finds ${answer} first`, async () => {
  const { hits } = await ask(question);
  expect(hits[0].id).toBe(answer);
  expect(hits.length).toBeGreaterThan(1); // the filler notes are found too, below it
  expect(hits[0].score).toBeGreaterThan(hits[1].score);
});
