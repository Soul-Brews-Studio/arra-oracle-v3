/**
 * Which documents earn a vector. FTS5 still indexes every document; this only decides what the
 * bulk vector rebuild (`src/scripts/index-model.ts`) spends embedding time on.
 *
 * Measured on a full-size oracle.db (530,357 rows, 2026-11-21):
 * - 4,295 rows are under 40 characters: pings, `---`, "yo". Their vectors sit near every short
 *   query and push real hits down. facebook-oracle's brain drops the same band.
 *   A note of its own (the only row of its file) is no ping: "aunt Nok lives in Rayong", or a Thai sentence of 23 characters, is
 *   what a person writes into a file of notes, and without a vector it was not found beside notes that have one. It needs 6 letters
 *   or digits. Messages between agents (ψ/inbox/) are files of their own too, and there a short one is a ping.
 * - `ψ/learn/<owner>/<repo>/origin/` holds copies of other repos' files made by /learn, not notes
 *   written here. One book under `transcriber-oracle/ψ/learn/.../origin/` alone is stored four
 *   ways (FULL_TEXT, TEXT_ONLY and two monthly volumes, about 26k chunks). They stay searchable by
 *   keyword; semantic search covers what the fleet wrote itself.
 */

import type { VectorDocument } from '../vector/types.ts';

export const MIN_VECTOR_CHARS = 40;
const MIN_NOTE_LETTERS = 6;
const letters = (text: string): number => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
const INBOX = /(^|\/)ψ\/inbox\//;
const LEARN_ORIGIN = /(^|\/)ψ\/learn\/(.+\/)?origin\//;

export interface VectorDocFilterOptions {
  /** for every row, a note of its own too */
  minChars?: number;
  /** keep documents under ψ/learn/<owner>/<repo>/origin/ (default false) */
  keepLearnOrigin?: boolean;
}

export interface VectorDocFilterResult {
  kept: VectorDocument[];
  tooShort: number;
  learnOrigin: number;
}

export function isLearnOrigin(sourceFile: unknown): boolean {
  return typeof sourceFile === 'string' && LEARN_ORIGIN.test(sourceFile);
}

export function filterVectorDocs(docs: VectorDocument[], opts: VectorDocFilterOptions = {}): VectorDocFilterResult {
  const rowsOf = new Map<unknown, number>();
  for (const doc of docs) rowsOf.set(doc.metadata?.source_file, (rowsOf.get(doc.metadata?.source_file) ?? 0) + 1);
  const ownNote = ({ metadata, document }: VectorDocument) => !!metadata?.source_file && rowsOf.get(metadata.source_file) === 1
    && !INBOX.test(String(metadata.source_file)) && letters(document) >= MIN_NOTE_LETTERS;
  const minChars = opts.minChars ?? MIN_VECTOR_CHARS;
  const kept: VectorDocument[] = [];
  let tooShort = 0;
  let learnOrigin = 0;
  for (const doc of docs) {
    if (!opts.keepLearnOrigin && isLearnOrigin(doc.metadata?.source_file)) learnOrigin += 1;
    else if (doc.document.trim().length < minChars && !(opts.minChars === undefined && ownNote(doc))) tooShort += 1;
    else kept.push(doc);
  }
  return { kept, tooShort, learnOrigin };
}
