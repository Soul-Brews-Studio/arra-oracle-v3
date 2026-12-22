/** One made-up vault with every case that once moved a words-only note above an exact or a meaning hit (#3436). */
import { others, put, putAll, type Note } from '@tests/_support/thai-words-kit.ts';

const long = 'แล้วก็ซื้อของเข้าบ้านอีกหลายอย่างตามรายการ '.repeat(8);
export const ONE = 'ล้างแอร์ห้องนอน';
export const TWO = 'ปั๊มน้ำพัทยาต้องเปลี่ยนอะไร';
export const THREE = 'คู่มือสระว่ายน้ำที่ภูเก็ต';
export const HITS: Record<string, Array<[string, number]>> = {
  [ONE]: [['cooling', 0.72], ['mixed', 0.6], ['hold2', 0.4], ['old-meaning', 0.35], ['boosted-meaning', 0.3]],
  [TWO]: [['ans', 0.72], ['mid', 0.35], ['far1', 0.3], ['far2', 0.28]],
  [THREE]: [['old-guide', 0.7], ['rival', 0.68]],
};
const notes: Record<string, Note | string> = {
  // ONE: two phrase holders, one weak and long; words-only notes that are short, boosted, linked, hidden or superseded
  hold1: { text: `จดไว้ว่าล้างแอร์ห้องนอนเมื่อวันเสาร์ ${long}`, created: 5 },
  hold2: { text: `ช่างบอกให้ล้างแอร์ห้องนอนทุกหกเดือน ${long}${long}`, created: 3 },
  'word-principle': { text: 'แอร์ในห้องครัวต้องล้าง ห้องนอน แอร์', tier: 'principle', created: 50 },
  'word-linked': { text: 'นอน ห้อง แอร์ ล้าง', entities: [ONE], created: 60 },
  'word-archived': { text: 'ล้าง แอร์ ห้อง', tier: 'archive' },
  'word-old': { text: 'ล้าง แอร์ บ่อย ๆ', supersededBy: 'word-new', supersededAt: 9 },
  'word-new': { text: 'Rinse the filter monthly.', entities: [ONE], tier: 'principle', created: 70 },
  cooling: 'Cleaning the bedroom air conditioner, step by step.',
  mixed: { text: 'ห้องนอนเย็นช้า ให้ดูแอร์', created: 4 }, // a meaning hit that holds words too
  'old-meaning': { text: 'Air filter notes, first try.', supersededBy: 'word-stands-in', supersededAt: 9 },
  'word-stands-in': 'ล้าง ไส้กรอง แอร์',
  'boosted-meaning': { text: 'Keep rooms cool.', tier: 'principle' },
  // TWO: no phrase holder, newer notes that share one common word, a superseded words-only hit with a linked successor
  ans: { text: 'Replace the impeller of the pump.', created: 2 },
  mid: { text: 'Pump sounds, a list.', created: 3 },
  far1: 'Harbour walk.', far2: 'Hotel receipts.',
  'pump-old': { text: 'ปั๊มน้ำ พัทยา ต้องเปลี่ยน', supersededBy: 'pump-new', supersededAt: 9 },
  'pump-new': { text: 'New seaside pump manual.', entities: [TWO] },
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`newer${i}`, { text: `ต้องไปตลาดวันที่ ${i + 1}`, created: 100 + i }])),
  // THREE: a superseded meaning hit whose successor is itself found by words
  'old-guide': { text: 'Pool guide, old print.', supersededBy: 'new-guide', supersededAt: 9 },
  'new-guide': { text: 'คู่มือ สระว่ายน้ำ ภูเก็ต ฉบับใหม่', entities: [THREE] },
  rival: { text: 'Another pool guide.', entities: [THREE] },
  ...others(20),
};
export function fillVault(): void {
  putAll(notes);
  for (const name of ['hold1', 'word-principle', 'word-linked', 'word-old', 'newer1', 'new-guide']) {
    const note = notes[name] as Note;
    for (const origin of ['hub:demo', 'hub:second']) put(`${origin}:${name}`, { ...note, supersededBy: undefined, origin });
  }
  put('hub:wordsonly:a', { text: 'แอร์ ห้อง นอน', origin: 'hub:wordsonly' });
}
