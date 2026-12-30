/**
 * The one ordered list of a search; every page is a slice of it (#3466). GET /api/search and the oracle_search tool share it.
 */
import { oneChunkPerFile } from './one-per-file.ts';
import { wordsAfter } from './thai-words.ts';

type Listed = { id?: string; score?: number };
const fileOf = (hit: object) => (hit as { source_file?: string }).source_file;

export interface OneList<T> {
  /** Rows whose place is fixed: page 1 of a relevance search. */
  first?: T[];
  /** The whole answer in order: the rest of it follows `first`. */
  whole: T[];
  /** Notes only the words of a Thai question find: after everything else (thai-words.ts). */
  words?: T[];
  onePerFile?: boolean;
  /** Last ordering of the rest. */
  order?: (rows: T[]) => T[];
}

export function oneList<T extends Listed>({ first = [], whole, words = [], onePerFile = false, order = (rows) => rows }: OneList<T>): T[] {
  let rest = whole;
  if (first.length) {
    const shown = new Set(first.map((hit) => hit.id));
    const held = new Set(whole.map((hit) => hit.id));
    // A wider read can pick another chunk of a file that `first` already shows.
    const files = new Set(onePerFile && oneChunkPerFile() ? first.filter((hit) => !held.has(hit.id)).map(fileOf).filter(Boolean) : []);
    rest = whole.filter((hit) => !shown.has(hit.id) && !files.has(fileOf(hit)));
  }
  const list = [...first, ...order(rest)];
  return words.length ? [...list, ...wordsAfter(list, words, onePerFile)] : list;
}
