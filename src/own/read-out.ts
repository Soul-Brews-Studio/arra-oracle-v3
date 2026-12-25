/**
 * A note as somebody would read it out: its sentences without the marks of the layout. A row of a table is read with the
 * names of its columns, a list goes on with commas, a heading stands before what is below it. Code, check boxes and the
 * address behind a link stay as they were typed: they can be the answer.
 */
import { withoutExpansions } from '@/search/acronyms.ts';

/** As many letters as are shown of one note. A sentence that is longer lies in parts of a fifth of that. */
export const ROOM = 220;
const PART = ROOM / 5;

type Kind = 'heading' | 'text' | 'item' | 'row' | 'code';
/** `block`: the paragraph, list, table or piece of code it is of. */
interface Line { kind: Kind; text: string; block: number }
export interface Sentence extends Line {
  line: number;
  /** What is read between the sentence before and this one. */
  glue: string;
  /** The heading it stands under. */
  under: string;
  /** The sentence before it goes on here: it was too long to be shown whole. */
  goesOn: boolean;
}

/** What the learn tools write below the words of an agent. The title above them is the beginning of their first line. */
const FOOTER = /\n-{3,}[^\S\n]*\n\*Added via Oracle Learn\*\s*$/;
const FENCE = /^\s*(?:```|~~~)/;
const RULER = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const QUOTED = /^\s*(?:>\s?)+/;
const ITEM = /^\s*(?:[-*+•]|\d{1,3}[.)])\s+/;
const LINK = /!?\[([^\]]*)\]\(\s*<?((?:[^()\s>]|\([^()\s]*\))+)>?(?:\s+["'(][^)]*)?\s*\)/g;
const hasWords = (text: string) => /[\p{L}\p{N}]/u.test(text);

/** Without the marks of links and of emphasis. What stands between backticks is code. */
const plain = (text: string): string => text.trim().split(/(`[^`]+`)/).map((part, n) => (n % 2 ? part : part
  .replace(LINK, (_, words: string, to: string) => (/^(?:https?|mailto):/.test(to) && to !== words ? `${words} (${to})`.trim() : words))
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
  .replace(/(?<![A-Za-z0-9*])(\*{1,3})(?=[^\s*])(.+?)(?<=[^\s*])\1(?![A-Za-z0-9*])/g, '$2'))).join('');

const isRow = (row = '') => /^\s*\|.*\|\s*$/.test(row);
const cellsOf = (row: string) => row.trim().slice(1, -1).split(/(?<!\\)\|/).map(plain);
const named = (cells: string[], columns: string[]) => cells.map((cell, n) => (cell && columns[n] ? `${columns[n]}: ${cell}` : cell)).filter(Boolean).join(', ');

/** Is this row the rest of the line before? An editor wraps a paragraph where its window ends, and what belongs to a list's item is set in. */
const isWrapped = (last: Line, row: string) =>
  (last.kind === 'text' && (last.text.length >= 50 || /^\s*[a-z]/.test(row))) || (last.kind === 'item' && /^\s{2,}/.test(row));

/** The index can cut a long note inside a piece of code. The first mark that is met then ends it: code above, and nothing below. */
function beginsInCode(rows: string[]): boolean {
  const mark = rows.findIndex((row) => FENCE.test(row));
  return mark > 0 && !hasWords(rows[mark]!) && hasWords(rows[mark - 1]!) && !hasWords(rows[mark + 1] ?? '');
}

function linesOf(note: string): Line[] {
  const out: Line[] = [], rows = note.split(/\r?\n/);
  let block = 0, fenced = beginsInCode(rows), columns: string[] = [];
  for (const [n, whole] of rows.entries()) {
    const row = whole.replace(QUOTED, ''), last = out.at(-1), heading = HEADING.exec(row)?.[1];
    const add = (kind: Kind, text: string) => { if (last?.kind !== kind) block++; out.push({ kind, text, block }); };
    if (FENCE.test(row)) { fenced = !fenced; block++; }
    else if (!hasWords(row)) { block++; if (!RULER.test(row)) columns = []; } // a blank line; below the names of the columns goes a ruler
    else if (fenced) add('code', whole.trim());
    else if (isRow(row) && RULER.test(rows[n + 1] ?? '')) columns = cellsOf(row);
    else if (isRow(row)) add('row', named(cellsOf(row), columns));
    else if (heading) add('heading', plain(heading));
    else if (ITEM.test(row)) add('item', plain(row.replace(ITEM, '')));
    else if (last?.block === block && isWrapped(last, row)) last.text += ` ${plain(row)}`;
    else add('text', plain(row));
  }
  return out;
}

function glueOf(before: Line, next: Line): string {
  if (/[.!?。:;,…]["”')\]]*$/.test(before.text)) return ' ';
  if (before.kind === 'heading' || (before.kind === 'text' && next.kind === 'item')) return ': ';
  if (before.kind === next.kind && next.kind === 'item') return ', ';
  if (before.kind === next.kind && next.kind === 'row') return '; ';
  return ' / ';
}

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
const wordsOf = (text: string) => [...segmenter.segment(text)].map(({ segment }) => segment);
/** The first and the last 220 letters of a text, in whole words. */
export const firstOf = (text: string): string =>
  (text.length <= ROOM ? text : `${wordsOf(text.slice(0, ROOM)).slice(0, -1).join('').trimEnd()} …`);
export const lastOf = (text: string): string =>
  (text.length <= ROOM ? text : `… ${wordsOf(text.slice(-ROOM)).slice(1).join('').trimStart()}`);

/** Written without a space between its words. */
const JOINED = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** The words of a sentence with the spaces behind them. What has no end (a key, an address) is cut where it is too long. */
const unitsOf = (sentence: string): string[] => sentence.split(/(?<=\s)/).flatMap((run) => {
  if (run.length <= PART) return [run];
  if (JOINED.test(run)) return wordsOf(run);
  return run.length <= ROOM ? [run] : run.match(new RegExp(`.{1,${PART}}`, 'gsu'))!;
});

/** A sentence that is too long, in parts that end where a word ends. */
function partsOf(sentence: string): string[] {
  if (sentence.length <= ROOM) return [sentence];
  const out: string[] = [''];
  for (const unit of unitsOf(sentence)) {
    if (out.at(-1) && out.at(-1)!.length + unit.length > PART) out.push('');
    out[out.length - 1] += unit;
  }
  return out;
}

/** Where one sentence ends and the next begins: Thai has no capitals. */
const BETWEEN = /(?<=[.!?。])\s+(?=[\p{Lu}\p{Script=Thai}\d"“])/u;

export function sentencesOf(note: string): Sentence[] {
  const lines = linesOf(withoutExpansions(note).replace(FOOTER, '')), out: Sentence[] = [];
  if (lines[0]?.kind === 'heading' && lines[1]?.text.startsWith(lines[0].text)) lines.shift();
  let under = '';
  for (const [n, line] of lines.entries()) {
    if (line.kind === 'heading') under = '';
    const sentences = line.kind === 'code' || line.kind === 'row' ? [line.text] : line.text.split(BETWEEN);
    for (const [s, sentence] of sentences.entries()) {
      const before = s ? ' ' : n ? glueOf(lines[n - 1]!, line) : '';
      for (const [p, text] of partsOf(sentence).entries()) out.push({ ...line, text, line: n, under, glue: p ? '' : before, goesOn: p > 0 });
    }
    if (line.kind === 'heading') under = line.text;
  }
  return out;
}
