/** What a file itself says about who wrote it. A row or a trace may name a path its space never wrote. */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { withoutExpansions } from '../search/acronyms.ts';
import { indexableBody, parseFrontmatterString } from './frontmatter.ts';
import { headText } from './note-head.ts';
import { firstWords, hashOfWords } from './note-words.ts';

/** A tool stores the row and writes the file in one call. Clocks and copies round; ten minutes is far from both. */
export const SLACK_MS = 10 * 60_000;

/** The file is older than what is said to have written it: it was there before. */
export const olderThan = (file: string, createdAt: number) => fs.statSync(file).mtimeMs < createdAt - SLACK_MS;

/** The id the server wrote into the head. A plain `id:` is anybody's: a person gives his own note one. */
const idIn = (content: string) => parseFrontmatterString(content, ['arra_id']);
export const idInFile = (file: string): string | null => { const head = headText(file); return head === null ? null : idIn(head); };
const wordsIn = (content: string) => [indexableBody(content), content].map((text) => hashOfWords(withoutExpansions(text)));

/** The text has the words one of these notes was stored with, and no others. */
export function hasFirstWords(sqlite: Database, content: string, ids: string[]): boolean {
  const inFile = wordsIn(content);
  return ids.some((note) => { const first = firstWords(sqlite, note); return first !== null && inFile.includes(first[1]); });
}

/** The file says it is one of these notes: it carries its id, or its words. `words`: false when only the id counts (note-words.ts). */
export function isTextOf(sqlite: Database, file: string, ids: string[], words = true): boolean {
  const content = fs.readFileSync(file, 'utf-8'), id = idIn(content);
  return (!!id && ids.includes(id)) || (words && hasFirstWords(sqlite, content, ids));
}

/** The same question for many notes and files: which of these notes is the text of a file? The notes are read once. The words of one that is not `old` say nothing. */
export function noteOfText<T extends { ids: string[]; old: boolean }>(sqlite: Database, notes: T[]): (content: string) => T | undefined {
  const byId = new Map<string, T>(), byWords = new Map<string, T>();
  for (const note of notes) for (const id of note.ids) {
    const first = note.old ? firstWords(sqlite, id) : null;
    byId.set(id, note);
    if (first && !byWords.has(first[1])) byWords.set(first[1], note);
  }
  return (content) => byId.get(idIn(content) ?? '') ?? wordsIn(content).map((words) => byWords.get(words)).find(Boolean);
}

/** A trace's learning file repeats the question of the trace that wrote it. Null: the file has no such line, or is not there. */
export function traceWrote(file: string, query: string): boolean | null {
  let lines: string[];
  try { lines = fs.readFileSync(file, 'utf-8').split('\n', 12); } catch { return null; }
  const line = lines.find((item) => item.startsWith('trace_query: '));
  return line === undefined ? null : line === `trace_query: "${JSON.stringify(query).replace(/^"|"$/g, '')}"`;
}
