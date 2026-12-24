// What a note's card says, in plain words. The server sends a note's first line as `title` and the next lines, joined by
// spaces, as `preview` (src/tiers/queries.ts), so both still carry the file's Markdown: table pipes, `**`, `###`, the YAML
// head, and on a note that is split at its headings the file's own name in front ("<file> - <heading>: <text>",
// src/indexer/parser.ts). Only the card's words change here; the note, its file and its page stay as they are.
import { plainWords } from './plainWords';

export interface CardText { title: string; excerpt: string }
export interface CardSource { title?: string | null; preview?: string | null; source_file: string }

/** A longer first line is a heading with the note's first sentence behind it: the title ends at the colon. */
const LONG_LINE = 80;
/** A heading shorter than this ("Notes", "Summary") does not say which note it is. */
const SHORT_HEADING = 12;
/** What is left of a sentence when the title took the rest: too little for a line of its own. */
const SHORT_TAIL = 40;

const fileName = (sourceFile: string): string => (sourceFile.split('/').pop() ?? sourceFile).replace(/\.md$/i, '');

/** `2026-12-21_14.05_disk-full-rule` reads "Disk full rule". One word (`readme`, `soul`) says too little for a title: ''. */
export function nameInWords(sourceFile: string): string {
  const words = fileName(sourceFile).replace(/\d{4}-\d{2}-\d{2}/g, ' ').replace(/^\s*[-_]?\s*\d{1,2}[.:]\d{2}(?=[-_\s])/, ' ')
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

/** `# Title and then the text`: the title ends where the text's own Markdown starts, for the lines came joined. */
function firstHeading(text: string): [string, string] {
  const mark = /^#{1,6}\s+/.exec(text);
  if (!mark) return ['', text];
  const line = text.slice(mark[0].length);
  const end = /\s(?=#{1,6}\s|>\s|\||[-*+]\s|\d+\.\s|\*\*|-{3,}(?:\s|$)|`{3})/.exec(line);
  return end ? [line.slice(0, end.index), line.slice(end.index + 1)] : [line, ''];
}

/** `Heading: text`: the heading ends where raw Markdown starts, or at the first colon of a long line. */
function splitLine(line: string): [string, string] {
  const at = /:\s+(?=[|>#`*_]|[-+]\s|\d+\.\s|-{3,})/.exec(line) ?? (line.length > LONG_LINE ? /:\s+/.exec(line) : null);
  return at && at.index <= LONG_LINE ? [line.slice(0, at.index), line.slice(at.index + at[0].length)] : [line, ''];
}

/** The title and the excerpt of a note's card, both free of Markdown. */
export function cardText({ title, preview, source_file: file }: CardSource): CardText {
  const line = (title ?? '').trim();
  const rest = (preview ?? '').replace(/\s*(?:-{3,}\s*)?\*Added via Oracle Learn\*\s*$/, '').trim();
  const name = nameInWords(file) || fileName(file);

  if (/^---(?:\s|:|$)/.test(line)) {
    const [heading, text] = firstHeading(afterYamlHead(rest));
    return { title: plainWords(heading) || name, excerpt: plainWords(text) };
  }

  const front = [file.replace(/\.md$/i, ''), fileName(file)].find((own) => line.startsWith(`${own} - `));
  const [head, first] = splitLine((front ? line.slice(front.length + 3) : line).replace(/^#{1,6}\s+/, ''));
  const heading = plainWords(head).replace(/\s*:$/, '');
  const text = plainWords(`${first} ${rest}`);
  // The file's name stands in front only when the note has no title of its own. Then the name in words is the title, and
  // the note's first heading ("Summary", "What happened") opens the excerpt.
  if (heading && nameInWords(file) && (front || (first && heading.length < SHORT_HEADING))) {
    return { title: name, excerpt: text ? `${heading}${/[.!?…]$/.test(heading) ? '' : ':'} ${text}` : heading };
  }
  // A note saved without a title takes its first sentence for one, cut after 80 signs: the text has it whole, and the
  // excerpt does not say it a second time.
  const said = heading.replace(/…$/, '');
  if (!said || !text.startsWith(said)) return { title: heading || name, excerpt: text };
  const more = text.slice(said.length);
  const end = more.length <= SHORT_TAIL ? more.length : /^\S*/.exec(more)![0].length;
  return { title: said + more.slice(0, end), excerpt: more.slice(end).replace(/^[\s.:·…]+/, '') };
}
