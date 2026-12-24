/**
 * Private spaces never reach the shared vector store (#3383). A private space (ORACLE_PRIVATE_SPACES) is keyword-only:
 * its documents get no embedding, because the one shared store has no per-space wall. Every helper here is a no-op
 * (no SQL) when no space is private. An id is judged by its own row; one with no row by every note it can be a part of (`noteIdsOf`).
 */
import type { Database } from 'bun:sqlite';
import { tenantIdForWrite } from '../middleware/tenant.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';

type Db = Pick<Database, 'prepare'>;
const CHUNK = 500;
const NEVER_PRIVATE = new Set(['default', '*']);

/** The private space ids, lowercased, never 'default' or '*' in any case (ORACLE_PRIVATE_SPACES=Default is ignored). */
export function privateIdsLower(): string[] {
  return [...new Set([...privateSpaces()].map((p) => p.trim().toLowerCase()))].filter((p) => p && !NEVER_PRIVATE.has(p));
}

/** True when this write runs inside a private space, so it must not queue or write vectors. */
export function privateTenantWrite(): boolean {
  return privateSpaces().size > 0 && isPrivateSpace(tenantIdForWrite());
}

const ENTITY = ':entity:';
export const MAX_ID_LENGTH = 2048;
export const MAX_ID_PARTS = 16;

/** Too long, or too many chunk and entity parts, to be a real id. Cutting one with thousands of markers held the server for seconds. */
export const strangeId = (id: string): boolean => id.length > MAX_ID_LENGTH || (id.match(/:entity(?=:)|__chunk_(?=\d)/g)?.length ?? 0) > MAX_ID_PARTS;

/**
 * Every note an id can belong to, the closest (longest) first: the id itself, then what is left without an entity part
 * (`<note>:entity:<key>`) or a chunk part (`<note>__chunk_<n>`). A note's OWN id may hold `:entity:` too, so an id is cut at every
 * marker, not only at the first. An id with a row of its own IS that note: ask for the others only when it has none.
 * A strange id (`strangeId`) is not cut: whoever asks something about it takes the safe answer.
 */
export function noteIdsOf(id: string): string[] {
  if (strangeId(id)) return [id];
  const found = new Set([id]);
  for (const one of found) { // a set grows while it is walked: every shorter id is cut again
    for (let at = one.lastIndexOf(ENTITY); at > 0; at = one.lastIndexOf(ENTITY, at - 1)) found.add(one.slice(0, at));
    const whole = one.replace(/__chunk_\d+$/, '');
    if (whole) found.add(whole);
  }
  return [...found].sort((a, b) => b.length - a.length);
}

/** Of these ids (document, chunk or entity ids), the ones that are a private space's: by the id's own row, and with no such row when ANY note it can belong to is private, or when it is a strange id. */
export function privateDocIds(sqlite: Db, ids: string[]): Set<string> {
  const priv = new Set(privateIdsLower());
  const out = new Set<string>();
  if (priv.size === 0 || ids.length === 0) return out;
  const asked = [...new Set(ids.flatMap(noteIdsOf))];
  const hidden = new Map<string, boolean>();
  for (let i = 0; i < asked.length; i += CHUNK) {
    const slice = asked.slice(i, i + CHUNK);
    const rows = sqlite.prepare(`SELECT id, lower(tenant_id) AS space FROM oracle_documents WHERE id IN (${slice.map(() => '?').join(',')})`)
      .all(...slice) as Array<{ id: string; space: string | null }>;
    for (const row of rows) hidden.set(row.id, priv.has(row.space ?? ''));
  }
  for (const id of closedAmong(sqlite as Database, ids)) out.add(id); // it may be one: no vector is made of it either
  for (const id of ids) if (hidden.get(id) ?? (strangeId(id) || noteIdsOf(id).some((one) => hidden.get(one)))) out.add(id);
  return out;
}

/**
 * Of these ids (document, chunk or entity ids), the ones that name a note of a private space other than `me` (by the closest note that has a row), or are
 * strange. Its own row is on no list of closed notes, because nobody else ever gets it: a record that another space keeps (a search log, a trace) may hold its id all the same.
 */
export function idsOfOtherPrivateSpaces(sqlite: Db, ids: string[], me: string): Set<string> {
  const theirs = privateIdsLower().filter((space) => space !== me), out = new Set<string>();
  if (theirs.length === 0 || ids.length === 0) return out;
  const isTheirs = new Map((sqlite.prepare('SELECT id, lower(tenant_id) AS space FROM oracle_documents WHERE id IN (SELECT value FROM json_each(?))')
    .all(JSON.stringify([...new Set(ids.flatMap(noteIdsOf))])) as Array<{ id: string; space: string | null }>).map((row) => [row.id, theirs.includes(row.space ?? '')]));
  for (const id of ids) if (strangeId(id) || noteIdsOf(id).map((one) => isTheirs.get(one)).find((one) => one !== undefined)) out.add(id);
  return out;
}

/**
 * Of these ids, the ones that may not be queued or embedded: a private space's, and every one of them when the lookup
 * fails, because then nobody can say whose they are. Only a database with no documents table has nothing to look up.
 */
export function notEmbeddable(sqlite: Db, ids: string[]): Set<string> {
  try { return privateDocIds(sqlite, ids); } catch (error) {
    return /no such table: (main\.)?oracle_documents/i.test(error instanceof Error ? error.message : String(error)) ? new Set() : new Set(ids);
  }
}

/**
 * Of these ids, the ones with no row of their own, asked only while a space is private: nobody can say any more whose they were, so
 * they are treated as a private note's and not shown. There is no text to embed for them either.
 */
export function rowlessIds(sqlite: Db, ids: string[]): Set<string> {
  if (privateIdsLower().length === 0) return new Set();
  const gone = new Set(ids);
  const all = [...gone];
  for (let i = 0; i < all.length; i += CHUNK) {
    const slice = all.slice(i, i + CHUNK);
    for (const row of sqlite.prepare(`SELECT id FROM oracle_documents WHERE id IN (${slice.map(() => '?').join(',')})`).all(...slice) as Array<{ id: string }>) gone.delete(row.id);
  }
  return gone;
}

/** Drop the docs that belong to a private space, by their document row or by a private tenant in their metadata. */
export function dropPrivate<T extends { id: string; metadata?: Record<string, unknown> | null }>(sqlite: Db, docs: T[]): T[] {
  const priv = new Set(privateIdsLower());
  if (priv.size === 0 || docs.length === 0) return docs;
  const hidden = privateDocIds(sqlite, docs.map((d) => d.id));
  return docs.filter((d) => {
    const tag = d.metadata?.tenant_id ?? d.metadata?.tenantId ?? d.metadata?.tenant;
    return !hidden.has(d.id) && !(typeof tag === 'string' && priv.has(tag.toLowerCase()));
  });
}
