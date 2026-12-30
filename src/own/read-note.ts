/**
 * The words of a note's file, whatever program wrote it: UTF-8, UTF-16 as Windows writes it, or one byte for a letter as older programs did. In which
 * alphabet, such a file does not say: it is taken for Thai when its letters stand together as Thai ones do, else for a western language, and whoever
 * reads it is told so.
 */
import { isUtf8 } from 'node:buffer';
import fs from 'node:fs';
import type { Why } from './left-out.ts';

export type Words = { text: string; /** Which alphabet was guessed. */ guessed?: 'Thai' | 'western' } | { why: Why };

const START = 4096;
/** Null: an older Bun knows fewer of them. */
const decode = (bytes: Uint8Array, as: string): string | null => {
  try { return new TextDecoder(as as Bun.Encoding).decode(bytes); } catch { return null; }
};

/** Letters of UTF-16 come in twos, and of each pair one byte is nearly always 0 (western) or 0x0e (Thai). */
function utf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  const start = bytes.subarray(0, START), high = [0, 0];
  if (start.length < 4 || bytes.length % 2) return null;
  for (let i = 0; i < start.length; i++) if (start[i] === 0 || start[i] === 0x0e) high[i % 2]!++;
  const most = (start.length / 2) * 0.9;
  return high[1]! >= most && high[0]! < most / 2 ? 'utf-16le' : high[0]! >= most && high[1]! < most / 2 ? 'utf-16be' : null;
}

/** How many signs there are that no text holds. A zero is worse than all others. */
function signs(bytes: Uint8Array): number {
  const start = bytes.subarray(0, START);
  return start.includes(0) ? Infinity : start.filter((byte) => byte < 7 || (byte > 13 && byte < 32)).length;
}

/** Thai words are long rows of high bytes; in a western text a high byte (é, ü) stands alone among plain letters. */
function looksThai(bytes: Uint8Array): boolean {
  let high = 0, together = 0;
  for (let i = 0; i < Math.min(bytes.length, START); i++) {
    if (bytes[i]! < 0xa1) continue;
    high++;
    if (bytes[i - 1]! >= 0xa1 || bytes[i + 1]! >= 0xa1) together++;
  }
  return high > 0 && together / high > 0.8;
}

function wordsOf(bytes: Uint8Array): Words {
  const wide = utf16(bytes);
  if (wide) return { text: decode(bytes, wide) ?? '' };
  const odd = signs(bytes);
  if (odd / Math.min(bytes.length, START) > 0.3) return { why: 'no text' };
  const text = new TextDecoder().decode(bytes);
  if (isUtf8(bytes)) return { text };
  const broken = text.split('\ufffd').length - 1, foreign = [...text].filter((letter) => letter > '\x7f').length;
  if (broken / foreign < 0.1) return { text }; // a few broken letters in a text that is UTF-8
  const thai = looksThai(bytes), guess = odd ? null : decode(bytes, thai ? 'windows-874' : 'windows-1252');
  return guess === null ? { why: 'no text' } : { text: guess, guessed: thai ? 'Thai' : 'western' };
}

/** What these bytes say, in one spelling for line ends and letters; or why they say nothing. */
export function wordsIn(bytes: Uint8Array): Words {
  const words = bytes.length ? wordsOf(bytes) : { why: 'empty' as const };
  if ('why' in words) return words;
  const text = words.text.replace(/\r\n?/g, '\n').normalize('NFC').trim(); // trim takes the mark at the start of a file along
  return text ? { ...words, text } : { why: 'empty' };
}
export function readNote(file: string): Words {
  let bytes: Uint8Array;
  try { bytes = fs.readFileSync(file); } catch { return { why: 'shut' }; }
  return wordsIn(bytes);
}
