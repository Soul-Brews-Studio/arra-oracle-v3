/**
 * The fingerprint of a chunk's stored text: how the same note, copied into two vaults, is recognised.
 *
 * The input is the text the index holds (what oracle_fts and oracle_document_content return), normalised so a CRLF
 * copy or a trailing newline does not hide a duplicate: NFC, CRLF and CR to LF, trimmed. Nothing else is touched,
 * so two notes that differ in one word never share a fingerprint.
 */
import { createHash } from 'node:crypto';
import { MIN_VECTOR_CHARS } from './vector-doc-filter.ts';

/** A chunk shorter than this is never marked a duplicate: pings and `---` are not the same note (owner, 2026-12-21). */
export const DUP_MIN_CHARS = MIN_VECTOR_CHARS;

export const normaliseText = (text: string): string => text.normalize('NFC').replace(/\r\n?/g, '\n').trim();

export interface TextFingerprint { fingerprint: string; chars: number }

export function textFingerprint(text: string): TextFingerprint {
  const normal = normaliseText(text);
  return { fingerprint: createHash('sha256').update(normal).digest('hex'), chars: normal.length };
}
