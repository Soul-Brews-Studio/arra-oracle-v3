/**
 * What the search of this arra finds. It is the search of every other door, asked inside this process (app.ts): it finds
 * and orders the notes, and decides nothing about them.
 */
import { sqlite } from '@/db/index.ts';
import { DEFAULT_CHUNK_CHARS } from '@/indexer/chunker.ts';
import { withoutExpansions } from '@/search/acronyms.ts';
import { FTS_CONTENT_BY_ID, ftsContentIn } from '@/search/fts-lookup.ts';
import { askOwnArra } from './app.ts';
import { modelInUse } from './meaning.ts';
import { firstOf, lastOf } from './read-out.ts';

/** A note, or the piece of a long one that comes nearest. */
export interface Hit {
  id: string; source_file: string; content: string;
  /** From the question, when it was found by its meaning. */
  distance?: number;
}
/** `away`: this arra has an embedder, and it does not answer now. */
export interface Results { hits: Hit[]; by: 'meaning' | 'words' | 'away' }

/** A search that failed is no answer, above all not the answer that nothing is known. */
export async function getJson<T>(route: string): Promise<T> {
  const answer = await askOwnArra(route), said = await answer.json() as T & { error?: string };
  if (!answer.ok) throw new Error(`I could not search: ${said.error ?? `status ${answer.status}`}`);
  return said;
}

/** So many notes are looked at. Which of them come first is decided in weigh.ts. */
const MANY = 20;
/** At most twenty notes, each once. */
export async function search(question: string): Promise<Results> {
  type Said = { results?: Hit[]; warning?: string };
  const { results = [], warning = '' } = await getJson<Said>(`/api/search?limit=${MANY}&q=${encodeURIComponent(question)}`);
  const by = !modelInUse() ? 'words' : /^Vector search error/.test(warning) ? 'away' : 'meaning';
  return { hits: results.filter(isThere), by };
}

/** A vector can outlive its note. */
const isThere = ({ id }: Hit) => sqlite.query('SELECT 1 FROM oracle_documents WHERE id = ?').get(id) !== null;

/** The words of a note. A long one lies in the index in pieces: what was cut there gets a little of its neighbours back. */
export function wordsOf(hit: Hit): string {
  const text = withoutExpansions(hit.content), [, note, place] = /^(.*__chunk_)(\d+)$/.exec(hit.id) ?? [];
  if (!note) return text;
  const piece = (by: number) => {
    const row = sqlite.prepare(FTS_CONTENT_BY_ID).get(`${note}${Number(place) + by}`) as { content: string } | null;
    return withoutExpansions(row?.content ?? '');
  };
  const before = piece(-1), after = piece(1), cut = cutBetween(before, text), goesOn = cutBetween(text, after);
  return `${cut === null ? '' : lastOf(before) + cut}${text}${goesOn === null ? '' : goesOn + firstOf(after)}`;
}

/** The words that a note begins with, as the index has them. */
export function firstWords(source: string): string {
  const rows = sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').all(source) as Array<{ id: string }>;
  const first = rows.find(({ id }) => /__chunk_0$|^(?!.*__chunk_\d+$)/.test(id));
  return first ? (sqlite.prepare(FTS_CONTENT_BY_ID).get(first.id) as { content: string } | null)?.content ?? '' : '';
}

/** So many pieces to each side: no key is longer. */
const FAR = 15;
/** What stands before and after this text in its note, when that lies in the index in pieces. */
export function around(id: string, text: string): [before: string, after: string] {
  const [, note, place] = /^(.*__chunk_)(\d+)$/.exec(id) ?? [], here = Number(place), all: Array<[at: number, words: string]> = [];
  if (!note) return ['', ''];
  const ids = Array.from({ length: 2 * FAR + 1 }, (_, n) => here - FAR + n).filter((n) => n >= 0 && n !== here);
  const rows = sqlite.prepare(ftsContentIn(ids.length)).all(...ids.map((n) => `${note}${n}`)) as Array<{ id: string; content: string }>;
  for (const row of rows) all.push([Number(row.id.slice(note.length)), withoutExpansions(row.content)]);
  const between = (one: string, next: string) => cutBetween(one, next) ?? '\n\n';
  let before = '', after = '', last = text;
  for (const [n, words] of all.sort((a, b) => a[0] - b[0])) {
    if (n < here) { before += words + between(words, all.find(([other]) => other === n + 1)?.[1] ?? text); continue; }
    after += between(last, words) + words;
    last = words;
  }
  return [before, after];
}

/**
 * What stood where a note was cut. A line of more than 800 letters is cut wherever that falls, a paragraph of more than that
 * at the end of a line, when the next one has no room any more. Between two paragraphs nothing is missing: null.
 */
function cutBetween(one: string, next: string): '' | '\n' | null {
  if (!one || !next) return null;
  if (one.length === DEFAULT_CHUNK_CHARS) return '';
  const paragraph = one.split(/\n\s*\n/).at(-1)!, line = next.split('\n', 1)[0]!;
  return paragraph.includes('\n') && one.length + 1 + line.length > DEFAULT_CHUNK_CHARS ? '\n' : null;
}
