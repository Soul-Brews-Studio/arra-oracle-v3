/**
 * Private spaces never reach the shared vector store (#3383). A private space (ORACLE_PRIVATE_SPACES) is keyword-only:
 * its documents get no embedding, because the one shared store has no per-space wall. Every helper here is a no-op
 * (no SQL) when no space is private. Entity sidecar ids (`<doc id>:entity:<n>`) are judged by their base document.
 */
import type Database from 'bun:sqlite';
import { tenantIdForWrite } from '../middleware/tenant.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';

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

/** The document id an embedding id stands for: an entity sidecar id points at its base document. */
export function baseDocId(id: string): string {
  const at = id.indexOf(':entity:');
  return at === -1 ? id : id.slice(0, at);
}

/** Of these ids (document or entity ids), the ones whose document lives in a private space. */
export function privateDocIds(sqlite: Db, ids: string[]): Set<string> {
  const priv = privateIdsLower();
  const out = new Set<string>();
  if (priv.length === 0 || ids.length === 0) return out;
  const bases = [...new Set(ids.map(baseDocId))];
  const hidden = new Set<string>();
  for (let i = 0; i < bases.length; i += CHUNK) {
    const slice = bases.slice(i, i + CHUNK);
    const rows = sqlite.prepare(
      `SELECT id FROM oracle_documents WHERE id IN (${slice.map(() => '?').join(',')}) AND lower(tenant_id) IN (${priv.map(() => '?').join(',')})`,
    ).all(...slice, ...priv) as Array<{ id: string }>;
    for (const row of rows) hidden.add(row.id);
  }
  for (const id of ids) if (hidden.has(baseDocId(id))) out.add(id);
  return out;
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
