// What a note's card says, in plain words. The server sends a note's first line as `title` and the next lines, joined by
// spaces, as `preview` (src/tiers/queries.ts), so both still carry the file's Markdown: table pipes, `**`, `###`, the YAML
// head, and on a note that is split at its headings the file's own name in front ("<file> - <heading>: <text>",
// src/indexer/parser.ts). Only the card's words change here; the note, its file and its page stay as they are. A note with a
// title in its YAML head comes as "<title> - <heading>: <text>": which part is the title is not told, so both stay in it.
import { plainWords } from './plainWords';

export interface CardText { title: string; excerpt: string }
export interface CardSource { title?: string | null; preview?: string | null; source_file: string }

/** A longer first line is a heading with the note's first sentence behind it: the title ends at the colon. */
const LONG_LINE = 80;
/** A heading shorter than this ("Notes", "Summary") does not say which note it is. */
const SHORT_HEADING = 12;
/** A title of this length may be a first sentence that was cut (at 80 signs, before its marks went). */
const CUT_LINE = 60;
/** What is left of a sentence when the title took the rest: too little for a line of its own. */
const SHORT_TAIL = 40;
/** The rest of a cut word. More than this is no word: Thai has no space between words. */
const WORD_REST = 20;

export const fileName = (sourceFile: string): string => (sourceFile.split('/').pop() ?? sourceFile).replace(/\.md$/i, '');

/** `2026-12-21_14.05_disk-full-rule` reads "Disk full rule". One word (`readme`, `soul`) says too little for a title: ''. */
export function nameInWords(sourceFile: string): string {
  const words = fileName(sourceFile).replace(/\d{4}-\d{2}-\d{2}/g, ' ').replace(/^\s*_?\d{2}[.:]\d{2}(?=_)/, ' ')
    .split(/[-_\s]+/).filter(Boolean);
  if (words.length < 2) return '';
  const line = words.join(' ');
  return line[0].toUpperCase() + line.slice(1);
}

/** Where a note's file lives, short: its repository's name, else its folder. */
export function placeOf(sourceFile: string): string {
  const repo = /^github\.com\/[^/]+\/([^/]+)\//.exec(sourceFile);
  return repo ? repo[1] : sourceFile.split('/').slice(0, -1).join('/');
}

/** The text after the closing `---` of a YAML head; '' when the server's cut came before it. */
function afterYamlHead(preview: string): string {
  const end = /(?:^|\s)---(?:\s+|$)/.exec(preview);
  return end ? preview.slice(end.index + end[0].length) : '';
}

/**
 * `# Title and then the text`: the title ends where the text's own Markdown starts, for the lines came joined. A dash alone
 * may belong to the title, so it counts only when the title would be long.
 */
function firstHeading(text: string): [string, string] {
  const mark = /^#{1,6}\s+/.exec(text);
  if (!mark) return ['', text];
  const line = text.slice(mark[0].length);
  const next = /\s(?=(?:[-*+]\s)?(?:#{1,6}\s|>\s|\||\*\*|\[[ xX]\]\s|-{3,}(?:\s|$)|`{3})|\d+\.\s)/.exec(line);
  const dash = (next?.index ?? line.length) > LONG_LINE ? /\s(?=[-*+]\s)/.exec(line) : null;
  const end = dash?.index ?? next?.index ?? line.length;
  return [line.slice(0, end), line.slice(end + 1)];
}

/**
 * `Heading: text`: the heading ends where raw Markdown starts, or at a long line's first colon, not nearer than `from`
 * (`Fix: ...` alone names nothing). Behind the file's name (`split`) the first colon is always the heading's.
 */
function splitLine(line: string, from: number, split: boolean): [string, string] {
  const raw = /:\s+(?=[|*]|>\s|#{1,6}\s|[-+]\s|\d+\.\s|-{3,}|`{3})/.exec(line);
  const colon = split || line.length > LONG_LINE ? /:\s+/.exec(line) : null;
  const at = split ? colon : raw ?? (colon && colon.index >= from && colon.index <= LONG_LINE ? colon : null);
  if (!at) return [line, ''];
  const head = line.slice(0, at.index);
  // the colon may stand inside a bold: then its first half has no other half in the heading
  const halved = (head.match(/\*\*/g) ?? []).length % 2 === 1;
  return [halved ? head.replace(/\*\*(?=[^*]*$)/, '') : head, line.slice(at.index + at[0].length)];
}

/** The title and the excerpt of a note's card, both free of Markdown. */
export function cardText({ title, preview, source_file: file }: CardSource): CardText {
  const line = (title ?? '').trim();
  const rest = (preview ?? '').replace(/\s*(?:-{3,}\s*)?\*Added via Oracle Learn\*\s*$/, '').trim();
  const named = nameInWords(file);
  const name = named || fileName(file);

  if (/^---(?:\s|:|$)/.test(line)) {
    const [heading, text] = firstHeading(afterYamlHead(rest));
    const said = plainWords(heading);
    // no mark tells where a long heading ends: the file's name is the title, and nothing of the text is left out
    return named && said.length > LONG_LINE ? { title: named, excerpt: plainWords(`${said} ${text}`) } : { title: said || name, excerpt: plainWords(text) };
  }

  const names = [file.replace(/\.md$/i, ''), fileName(file)];
  if (line.endsWith('…') && names.some((own) => own.startsWith(line.slice(0, -1)))) return { title: name, excerpt: plainWords(rest) };
  const front = names.find((own) => line.startsWith(`${own} - `));
  // "<title> - # <heading>: <text>": the note's own title ends there, and a heading that repeats it is not said again.
  const titled = front ? null : / - (?=#{1,6}\s)/.exec(line);
  if (titled) {
    const own = plainWords(line.slice(0, titled.index)) || name;
    const said = plainWords(`${line.slice(titled.index + 3)} ${rest}`);
    return { title: own, excerpt: said.toLowerCase().startsWith(`${own.toLowerCase()}: `) ? said.slice(own.length + 2) : said };
  }
  const [head, first] = splitLine((front ? line.slice(front.length + 3) : line).replace(/^#{1,6}\s+/, ''), named ? 0 : SHORT_HEADING, !!front);
  const heading = plainWords(head).replace(/\s*:$/, '');
  const text = plainWords(`${first} ${rest}`);
  // The file's name stands in front only when the note has no title of its own. Then the name in words is the title, and
  // the note's first heading ("Summary", "What happened") opens the excerpt.
  if (heading && named && (front || (first && heading.length < SHORT_HEADING))) {
    return { title: named, excerpt: text ? `${heading}${/[.!?…]$/.test(heading) ? '' : ':'} ${text}` : heading };
  }
  // A note saved without a title takes its first sentence for one, cut after 80 signs: the text has it whole, and the
  // excerpt does not say it a second time.
  const said = heading.replace(/…$/, '');
  const cut = said.length >= CUT_LINE || said !== heading || said === text;
  if (!said || !cut || !text.startsWith(said)) return { title: heading || name, excerpt: text };
  const more = text.slice(said.length);
  const end = more.length <= SHORT_TAIL ? more.length : /^\S*/.exec(more)![0].length;
  if (more.length > SHORT_TAIL && end > WORD_REST) return { title: `${said}…`, excerpt: text };
  return { title: said + more.slice(0, end), excerpt: more.slice(end).replace(/^[\s.:·…]+/, '') };
}
