/**
 * The small words of a question, Thai and English: they stand in every note and say nothing of what is asked. For deciding whether a note FITS
 * a question, and for picking the sentence that is shown; the order of the search does not use them.
 */
const EN = 'a an the i me my mine we us our you your he him his she her it its they them their is are was were be been am do does did done have has had will would can could should may might must of to in on at for from by with about into over under and or but not no so if than then that this these those there here who whom whose what which when where why how much many any some all get got go went tell show find please again still ever'.split(' ');
const TH = 'อะไร ไหน ที่ไหน ที่ เมื่อไหร่ เมื่อไร เมื่อ เท่าไหร่ เท่าไร ใคร ทำไม ยังไง อย่างไร กี่ เรา ฉัน ผม ดิฉัน หนู เขา เธอ มัน ของ ใน บน กับ แก่ แด่ ให้ ได้ ไม่ ยัง ต้อง แล้ว เป็น มี อยู่ ไป มา ก็ และ หรือ จะ เพราะ ด้วย ตอน ถึง นี้ นั้น โน้น ควร คือ การ ความ จาก โดย แต่ ถ้า ไหม มั้ย บ้าง เอา ว่า ซึ่ง อีก กว่า ทุก แบบ ครับ ค่ะ คะ นะ เลย ตอนนี้ เคย กำลัง ตรง'.split(' ');
const SMALL = new Set([...EN, ...TH]);
const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
const stem = (word: string) => (/^[a-z]+$/.test(word) && word.length > 3 ? word.replace(/(?:ing|ed|es|s)$/, '') : word);

/** The words of a text that carry its meaning, each once, in its order. */
export const bigWords = (text: string): string[] => [...new Set([...segmenter.segment(text.normalize('NFC').toLowerCase())]
  .filter((part) => part.isWordLike).map((part) => part.segment.trim()).filter((word) => [...word].length > 1 && !SMALL.has(word)))];
export const wordStems = (text: string): Set<string> => new Set(bigWords(text).map(stem));
