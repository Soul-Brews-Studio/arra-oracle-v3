/**
 * The words of a question that say what is asked, without the small ones that stand in every note, Thai and English. By
 * them it is decided whether a note fits a question, which of two notes about one thing speaks of it, and which passage is
 * shown. The order of the search does not use them.
 */
const list = (words: string) => words.trim().split(/\s+/);
const SMALL = new Set([...list(`
  a an the i me my mine we us our you your he him his she her it its they them their is are was were be been am do
  does did done have has had will would can could should may might must of to in on at for from by with about into
  over under and or but not no so if than then that this these those there here who whom whose what which when where
  why how much many any some all get got go went tell show find please again still ever`), ...list(`
  อะไร ไหน ที่ไหน ที่ เมื่อไหร่ เมื่อไร เมื่อ เท่าไหร่ เท่าไร เท่า ไหร่ ไร ใคร ทำไม ยังไง อย่างไร กี่ เรา ฉัน ผม
  ดิฉัน หนู เขา เธอ มัน ของ ใน บน กับ แก่ แด่ ให้ ได้ ไม่ ยัง ต้อง แล้ว เป็น มี อยู่ ไป มา ก็ และ หรือ จะ เพราะ ด้วย
  ตอน ถึง นี้ นั้น โน้น ควร คือ การ ความ จาก โดย แต่ ถ้า ไหม มั้ย บ้าง เอา ว่า ละ ซึ่ง อีก กว่า ทุก แบบ ครับ ค่ะ คะ
  นะ เลย ตอนนี้ เคย กำลัง ตรง`)]);

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
/** One letter says nothing, one digit does: room 1 is not room 3. */
const saysSomething = (word: string) => ([...word].length > 1 || /\d/.test(word)) && !SMALL.has(word);

/** The words of a text that carry its meaning, each once, in its order. */
export function bigWords(text: string): string[] {
  const parts = [...segmenter.segment(text.normalize('NFC').toLowerCase())].filter(({ isWordLike }) => isWordLike);
  return [...new Set(parts.map(({ segment }) => segment.trim().replace(/['’]s$/, '')).filter(saysSomething))];
}

/** price, prices, priced; stop, stopped. */
const stem = (word: string) => (/^[a-z]+$/.test(word)
  ? word.replace(/(?<=...)(?:ing|ed|s)$/, '').replace(/([^aeiou])\1$/, '$1').replace(/(?<=..)e$/, '')
  : word);
export const wordStems = (text: string): Set<string> => new Set(bigWords(text).map(stem));

/** What a note says when it takes the place of an older one. */
const NEW = list(`
  new now chang\\w* mov(?:ed|es|ing) switch\\w* instead rais(?:ed|es|ing) goes\\sup went\\sup no\\slonger any\\s?more
  stopped retired cancel\\w* postponed returned replac\\w* since (?:paid|gave|brought|sent)\\s(?:\\w+\\s){0,3}back
  from\\s(?:january|february|march|april|may|june|july|august|september|october|november|december)`);
const NEW_IN_THAI = list(`
  เปลี่ยน ย้าย เลื่อน เลิก แทน ตั้งแต่ ตอนนี้ ใหม่ ขึ้น(?:เป็น|ค่า|ราคา) เริ่ม
  (?:โอน|ส่ง|จ่าย|ใช้)คืน คืน(?:ครบ|แล้ว|ให้)`);
const CHANGE = new RegExp(`\\b(?:${NEW.join('|')})\\b|${NEW_IN_THAI.join('|')}`, 'iu');
export const saysChanged = (text: string): boolean => CHANGE.test(text);
