/**
 * The fingerprint of one indexed chunk (`oracle_documents.index_hash`, migration 0056).
 *
 * It covers everything the writer derives from the FILE for a chunk: the text as stored (acronym-enriched, so an
 * edit of the expansion table rewrites the rows it touches), concepts, type, source file, project, tenant and the
 * provenance the frontmatter sets. Equal hash = writing the chunk again would produce the same row, FTS text,
 * links and pointers. It does NOT cover bookkeeping the indexer must leave alone on a re-read (indexed_at,
 * created_at, machine, usage, supersede marks) nor the tier, which is a pure function of policy and is compared
 * as a column.
 *
 * `updated_at` is hashed only when it came from the file. A parser without a frontmatter time stamps the parse
 * time, which is always at or after the start of the run; hashing it would change the hash on every run.
 */

import { createHash } from 'node:crypto';
import { saidAtMs } from '../content-types/said-at.ts';
import { enrichTextWithAcronyms } from '../search/acronyms.ts';
import type { OracleDocument } from '../types.ts';

/** Bump when extraction logic changes in a way the hashed fields cannot show (Thai segmenter, entity rules, pointer rules). true-to-file.ts makes the hash again from a stored row: after a bump, rows no run has read since are not proved by it. */
export const INDEX_HASH_VERSION = 1;

export interface HashContext {
  /** The run's project (a document's own project wins). */
  project: string | null;
  tenantId: string;
  /** Date.now() taken before the run read any file: a time at or after it is a parse-time stamp. */
  runStart: number;
}

export interface HashFields {
  text: string;
  concepts: string;
  type: string;
  sourceFile: string;
  project: string | null;
  tenantId: string;
  ingestedBy: string | null;
  saidBy: string | null;
  postedBy: string | null;
  saidAt: number | null;
  room: string | null;
  /** The type's own fields as the frontmatter spelled them, keys sorted. */
  ownFields: Array<[string, string]>;
  /** The file's own updated_at, or null when it is a parse-time stamp. */
  updatedAt: number | null;
}

/** The project the writer stores: the document's, else the run's, lowercased (write-doc.ts). */
export const effectiveProject = (doc: OracleDocument, runProject: string | null): string | null => (doc.project || runProject)?.toLowerCase() ?? null;

/** A time that cannot have been made by this run's parsers (they stamp Date.now() after runStart). */
export const isFileTime = (time: number, runStart: number): boolean => time > 0 && time < runStart;

export function hashFieldsOf(doc: OracleDocument, ctx: HashContext): HashFields {
  const node = doc.node;
  return {
    text: enrichTextWithAcronyms(doc.content),
    concepts: JSON.stringify(doc.concepts),
    type: doc.type,
    sourceFile: doc.source_file,
    project: effectiveProject(doc, ctx.project),
    tenantId: ctx.tenantId,
    ingestedBy: node?.ingested_by ?? null,
    saidBy: node?.said_by ?? null,
    postedBy: node?.posted_by ?? null,
    saidAt: saidAtMs(node?.said_at), // a date hashes as it did when it was stored as midnight UTC: no old row is rewritten
    room: node?.room ?? null,
    ownFields: Object.entries(node?.fields ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    updatedAt: isFileTime(doc.updated_at, ctx.runStart) ? doc.updated_at : null,
  };
}

/** `sha256:` plus 32 hex characters of the version and the fields, in one JSON array (no ambiguous joins). */
export function indexHashOf(fields: HashFields): string {
  const payload = JSON.stringify([INDEX_HASH_VERSION, fields.text, fields.concepts, fields.type, fields.sourceFile, fields.project, fields.tenantId, fields.ingestedBy, fields.saidBy, fields.postedBy, fields.saidAt, fields.room, fields.ownFields, fields.updatedAt]);
  return `sha256:${createHash('sha256').update(payload).digest('hex').slice(0, 32)}`;
}

export const indexHash = (doc: OracleDocument, ctx: HashContext): string => indexHashOf(hashFieldsOf(doc, ctx));
