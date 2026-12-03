// The character rules of OpenThai2.0-NLP-Core-Lite, ported from its Python runtime (_runtime.py, _wordseg.py).
// The model counts code points; JavaScript strings count UTF-16 units, so text is handled as code-point arrays
// here and offsets are mapped back to UTF-16 at the end (see Cps.u16).

/** Python's str.isspace, exactly (it differs from JS \s: \x1c-\x1f and \x85 are space, ﻿ is not). */
export function isSpace(cp: number): boolean {
  return (cp >= 9 && cp <= 13) || (cp >= 0x1c && cp <= 0x20) || cp === 0x85 || cp === 0xa0 || cp === 0x1680
    || (cp >= 0x2000 && cp <= 0x200a) || cp === 0x2028 || cp === 0x2029 || cp === 0x202f || cp === 0x205f || cp === 0x3000;
}

const DECIMAL = /^\p{Nd}$/u;
const LATIN_LETTER = /^(?=\p{L})\p{Script=Latin}$/u;
const LATIN_RANGES: Array<[number, number]> = [[0x41, 0x250], [0x1e00, 0x1f00], [0x2c60, 0x2c80], [0xa720, 0xa800], [0xab30, 0xab70], [0xff21, 0xff5b]];
const latinCache = new Map<number, boolean>();

export function isDecimal(cp: number): boolean {
  return (cp >= 0x30 && cp <= 0x39) || (cp >= 0x0e50 && cp <= 0x0e59) || (cp > 0x7f && DECIMAL.test(String.fromCodePoint(cp)));
}

/** A Latin letter (ASCII, accented, fullwidth) or a combining diacritical mark: runs of them are never cut. */
export function isLatin(cp: number): boolean {
  if (cp >= 0x300 && cp < 0x370) return true;
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) return true;
  if (cp < 0x80 || cp >= 0x10000 || cp === 0xaa || cp === 0xba) return false;
  let hit = latinCache.get(cp);
  if (hit === undefined) {
    hit = LATIN_RANGES.some(([lo, hi]) => cp >= lo && cp < hi) && LATIN_LETTER.test(String.fromCodePoint(cp));
    latinCache.set(cp, hit);
  }
  return hit;
}

/** The text as the model reads it (_view): control characters, ZWSP and BOM become spaces. */
export function viewCodePoints(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const hidden = (cp <= 0x08) || (cp >= 0x0e && cp <= 0x1b) || cp === 0x7f || cp === 0x200b || cp === 0xfeff;
    out.push(hidden ? 0x20 : (cp >= 0xd800 && cp <= 0xdfff ? 0xfffd : cp));
  }
  return out;
}

/** UTF-16 offset of each code-point offset (length n+1), to give callers JavaScript string offsets. */
export function u16Offsets(cps: number[]): Int32Array {
  const out = new Int32Array(cps.length + 1);
  for (let i = 0; i < cps.length; i++) out[i + 1] = out[i] + (cps[i] > 0xffff ? 2 : 1);
  return out;
}

/** Characters that never start a word (vowels and marks that follow a consonant), and the leading vowels
 * เ แ โ ใ ไ after which no word starts. */
export function noStart(cp: number): boolean {
  return (cp >= 0x0e30 && cp <= 0x0e3a) || cp === 0x0e45 || (cp >= 0x0e47 && cp <= 0x0e4e);
}
export function leading(cp: number): boolean {
  return cp >= 0x0e40 && cp <= 0x0e44;
}
