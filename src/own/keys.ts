/**
 * What an agent gets of a note that holds a key: the note, and a marker where the key stood. Which words are a key is decided in stays.ts, once for this and
 * for a pack; here is found where such a key begins and ends. A text is always looked at whole, before anything is cut from it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { slugifyTitle } from '@/util/slug.ts';
import { readNote } from './read-note.ts';
import { at } from './say.ts';
import { KEYS } from './stays.ts';

export const NO_KEY = '[a key, not shown]';
/** The same in the name of a file. */
export const NO_KEY_NAME = 'a-key-not-shown';

type Span = [from: number, to: number];

/** `password: `, `"api_key": `, `Bearer `: these words stay. */
const LABEL = /^(?:[a-z_-]+["']?\s*[:=]\s*|Bearer\s+)/i;
const BLOCK = /-----BEGIN [A-Z ]*PRIVATE KEY[\s\S]{0,20000}?-----END [A-Z ]*PRIVATE KEY[A-Z ]*-----/y;
/** One without its end: the lines that look like a part of it. */
const OPEN_BLOCK =
  /-----BEGIN [A-Z ]*PRIVATE KEY[A-Z ]*(?:-----)?[\w+/=\\]*(?:\n[ \t>]*(?:[\w+/=]*|(?:Proc-Type|DEK-Info|Version|Comment): [^\n]*)[ \t]*(?=\n|$))*/y;
const QUOTED = /\\?(["'`])((?:(?!\1)[^\n])*)/y;
/** To the next space; a quote ends it only where one closes, and Thai words go on without a space. */
const PLAIN = /(?:(?!["'`](?:[\s,;:)}\]]|$))[^\s\u0e00-\u0e7f])+/y;
const GOES_ON = /[\w+/=-]*/y;
const from = (pattern: RegExp, text: string, place: number) => { pattern.lastIndex = place; return pattern.exec(text); };

/** Where the key itself stands in what a pattern found at `start`. */
function keyAt(text: string, start: number, found: string): Span {
  if (found.startsWith('-----BEGIN')) return [start, start + (from(BLOCK, text, start) ?? from(OPEN_BLOCK, text, start))![0].trimEnd().length];
  const label = LABEL.exec(found)?.[0].length ?? 0, place = start + label;
  if (!label) return [start, place + found.length + from(GOES_ON, text, place + found.length)![0].length];
  const quoted = from(QUOTED, text, place);
  if (quoted) return [place + quoted[0].length - quoted[2]!.length, place + quoted[0].length];
  return [place, place + (from(PLAIN, text, place)?.[0].length ?? 0)];
}

/** Where keys stand, in their order, none beside or within another. */
function keysIn(text: string): Span[] {
  const all: Span[] = [];
  for (const key of KEYS) {
    const next = new RegExp(key.source, `${key.flags}g`);
    for (let found = next.exec(text); found; found = next.exec(text)) {
      const [begin, end] = keyAt(text, found.index, found[0]);
      if (end > begin) all.push([begin, end]);
      next.lastIndex = Math.max(end, found.index + 1);
    }
  }
  const apart: Span[] = [];
  for (const [begin, end] of all.sort((a, b) => a[0] - b[0])) {
    const last = apart.at(-1);
    if (last && begin <= last[1]) last[1] = Math.max(last[1], end); else apart.push([begin, end]);
  }
  return apart;
}

/** `before` and `after`: what stands around this text in its note. A key that was cut in two there is one again, and neither part of it is shown. */
export function withoutKeys(text: string, before = '', after = ''): string {
  const start = before.length;
  let out = '', done = 0;
  for (const [begin, end] of [...keysIn(before + text + after)].map(([a, b]) => [Math.max(0, a - start), Math.min(text.length, b - start)] as const)) {
    if (end <= begin) continue;
    out += text.slice(done, begin) + NO_KEY;
    done = end;
  }
  return out + text.slice(done);
}

/** The first words of a note are often its name: a key among them stands there too, in small letters, without its signs and perhaps cut short. */
const NAMED_FROM = 4000, SHORTEST = 6;
export function placeShown(file: string): string {
  const words = readNote(file), text = 'text' in words ? words.text : '';
  let name = path.basename(file).normalize('NFC');
  for (const [begin, end] of keysIn(text.slice(0, NAMED_FROM))) {
    const key = text.slice(begin, end), slug = slugifyTitle(key, key.length);
    for (const one of [key, slug]) {
      let length = one.length;
      while (length >= SHORTEST && !name.includes(one.slice(0, length))) length--;
      if (length >= SHORTEST) name = name.replace(one.slice(0, length), () => NO_KEY_NAME);
    }
  }
  return at(name === path.basename(file).normalize('NFC') ? file : path.join(path.dirname(file), name));
}

/** The files that `placeShown` calls by this name: more than one, when all that told them apart was the key. */
export function filesShownAs(place: string): string[] {
  if (!path.basename(place).includes(NO_KEY_NAME)) return [];
  let names: string[];
  try { names = fs.readdirSync(path.dirname(place)); } catch { return []; }
  const same = (file: string) => placeShown(file).normalize('NFC') === at(place).normalize('NFC');
  return names.map((name) => path.join(path.dirname(place), name)).filter((file) => /\.(?:mdx?|txt)$/i.test(file) && same(file));
}
