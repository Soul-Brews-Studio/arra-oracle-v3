/** Without spacing: a database kept Thai text cut into words, and a chunk is cut anywhere. */
export const squeezed = (text: string) => text.normalize('NFC').replace(/[\s\u200b]+/g, '');

/** Are the row's words those of the note? `some`: part of them, as after an edit. `shared`: how many letters of the row the note has, `lines`: which. */
export function compare(text: string, squeezedNotes: string[]): { is: 'all' | 'some' | 'none'; shared: number; size: number; lines: string[] } {
  // The indexer puts `<title> - <section>: ` before the words of a section.
  const lines = text.split('\n').map((line, i) => ({ whole: squeezed(line), rest: i === 0 ? squeezed(line.slice(line.indexOf(': ') + 1)) : '' })).filter((line) => line.whole);
  const letters = (some: typeof lines) => some.reduce((n, { whole }) => n + whole.length, 0), size = letters(lines);
  const has = (line: string) => line.length > 0 && squeezedNotes.some((note) => note.includes(line));
  const hits = lines.filter(({ whole, rest }) => has(whole) || has(rest));
  const said = { shared: letters(hits), size, lines: hits.map(({ whole, rest }) => (has(whole) ? whole : rest)) };
  if (!lines.length) return { is: 'none', ...said };
  if (hits.length === lines.length) return { is: 'all', ...said };
  const body = lines.slice(1); // a title put in front of the words, as a hub's row has it
  if (hits.length === body.length && !hits.includes(lines[0]!) && said.shared >= 40) return { is: 'all', ...said };
  return { is: hits.some(({ whole }) => whole.length >= 20) ? 'some' : 'none', ...said };
}
export const sameWords = (text: string, squeezedNotes: string[]) => compare(text, squeezedNotes).is;

/** This much of a note, and it is the note: one that quotes a page and says a word about it has less. */
export const WHOLE = 0.9;
/** The words somebody gave a tool for a note: only of these a page can have more or less. */
export interface Given { /** Without spacing. */ text: string; /** Its letters; what it says twice counts once. */ size: number }
/** What the learn tools write below the words. The title over them they make of the first line. */
const BELOW = /\n-{3,}[^\S\n]*\n\*Added via Oracle Learn\*\s*$/, TITLE = /^\s*# [^\n]*\n/;

/** The lines of a text without the marks of a heading. `rest`: of the first one, what comes after `<title> - <section>: `. */
function linesOf(text: string): Array<{ whole: string; rest: string }> {
  const bare = (line: string) => squeezed(line).replace(/^#+/, '');
  return text.split('\n').filter((line) => line.trim()).map((line, i) => ({ whole: bare(line), rest: i === 0 ? bare(line.slice(line.indexOf(': ') + 1)) : '' })).filter(({ whole }) => whole);
}

/** How many letters of the note these lines of it are, each line where the note says it first: one that is part of another, as a title is of the first line, adds nothing. */
function lettersAt(note: string, lines: string[]): number {
  const has = new Uint8Array(note.length);
  for (const line of new Set(lines)) has.fill(1, note.indexOf(line), note.indexOf(line) + line.length);
  return has.reduce((n, one) => n + one, 0);
}
/** Of the text of a note, without its head: what was given, not what the tool wrote around it. What it says twice counts once here as well, or a copy of it would have less than all. */
export function givenWords(text: string): Given {
  const lines = linesOf(BELOW.test(text) ? text.replace(BELOW, '').replace(TITLE, '') : text).map(({ whole }) => whole), note = lines.join('');
  return { text: note, size: lettersAt(note, lines) };
}
/** How many letters of the note these texts have together. */
const lettersOf = (texts: string[], { text: note }: Given): number =>
  lettersAt(note, texts.flatMap(linesOf).flatMap(({ whole, rest }) => (note.includes(whole) ? [whole] : rest && note.includes(rest) ? [rest] : [])));
/** How much of a note these texts have together, 1: all of it. `notes`: its words as they were stored, and as its file has them now. */
export const shareIn = (texts: string[], notes: Given[]): number => Math.max(0, ...notes.map((note) => lettersOf(texts, note) / note.size));
/** Nothing of the note is in this text: less than 20 letters, and that is not the whole of a short one. */
export const nothingOf = (text: string, notes: Given[]) => notes.every((note) => { const n = lettersOf([text], note); return n < 20 && n < note.size * WHOLE; });
