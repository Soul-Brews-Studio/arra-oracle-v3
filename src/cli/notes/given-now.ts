/** Which given-back files may be open now. The refusals of `notes give-back` are asked here, so the list, the dry run and the command have one answer. */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { isTextOf, noteOfText } from '@/indexer/file-evidence.ts';
import { namedByPrivateTools, type FirstIndexed } from '@/indexer/first-indexed.ts';
import { indexableBody } from '@/indexer/frontmatter.ts';
import { givenPaths, isGiven, plainPlace } from '@/indexer/given-back.ts';
import { noteIn } from '@/indexer/private-note-copies.ts';
import { privateNotes, type StrayAsk } from './strays.ts';

/** Has a file words of a private note, all of them or some? Asked with the file as it is, whatever its rows say. */
export function hasPrivateWords(sqlite: Database, ask: StrayAsk): (place: string) => boolean {
  const notes = privateNotes(sqlite, ask).filter((note) => note.ids.length);
  const whole = noteOfText(sqlite, notes), some = noteIn(sqlite, notes);
  const isAt = (file: string | null | undefined, place: string) => { try { return !!file && fs.realpathSync.native(file) === place; } catch { return false; } };
  return (place) => { try {
    const text = fs.readFileSync(place, 'utf-8'), near = whole(text) !== undefined ? null : some(indexableBody(text));
    // A private row may only point at the file: then the words of the note are those of the row, and not the file's own.
    return !near || (near.length > 0 && noteIn(sqlite, near.map(({ note }) => (isAt(note.file, place) ? { ...note, file: null } : note)))(indexableBody(text)).length > 0);
  } catch { return true; } };
}

export const placeOf = (o: { root: string; vaultRoot?: string | null }, file: string): string | null =>
  [o.root, o.vaultRoot].map((root) => (root ? plainPlace(root, file) : null)).find((place) => place !== null) ?? null;

/** Of the files a rule closed for want of proof (first-indexed.ts), the ones a person gave back and nothing else speaks against. */
export function givenNow(sqlite: Database, ask: StrayAsk, unproved: FirstIndexed[]): Set<string> {
  const given = unproved.length ? givenPaths(sqlite) : new Set<string>(), out = new Set<string>();
  if (!given.size) return out;
  const isPrivate = hasPrivateWords(sqlite, ask);
  for (const { file, tools } of unproved) { const place = placeOf(ask, file); if (place && isGiven(sqlite, place, tools) && !isPrivate(place)) out.add(file); }
  return out;
}

/** Files the default space had a row on before a tool of a private space pointed one there, whose words are not in it: what others have of such a file is no copy of that note. */
export function onlyPointedAt(sqlite: Database, ask: StrayAsk): Set<string> {
  const out = new Set<string>();
  for (const { file, tools } of namedByPrivateTools(sqlite, ask).filter((item) => item.unproved)) {
    const place = placeOf(ask, file);
    try { if (place && !isTextOf(sqlite, place, tools!)) out.add(place); } catch { /* cannot be read: not certain */ }
  }
  return out;
}
