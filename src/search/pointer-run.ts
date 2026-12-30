/**
 * Pointer-index update for a whole indexer run, linear in the size of the run (cluster B, B4).
 *
 * pointer-batch.ts did the same per 250 chunks: every slice re-read EVERY pointer row of the tenant to remove its
 * replaced ids, and re-sorted the doc list of every shared key it touched. On a corpus with hot keys
 * (`date|2026` lists nearly every document) that is hours for a full re-read. Here:
 *
 *   1. removal runs ONCE for the run: keyset pages over the tenant's rows, each page one transaction with a
 *      yield after it, dropping every replaced id in the same pass;
 *   2. adds are collected per generation of GENERATION chunks, then each touched key is read, merged with the
 *      new ids as two sorted lists (no Set, no re-sort) and written once per generation.
 *
 * The rows left behind are the ones the per-slice algorithm leaves (same ids, same sorted order); the equivalence
 * is pinned by tests/unit/search/pointer-run-equals-batch.test.ts. A key is written in batches of WRITE_BATCH
 * with a yield between them, so the event loop is never held for a whole generation (#3039, #3114).
 */
import type { Database } from 'bun:sqlite';
import { documentPointers, type PointerInput } from './pointer-index.ts';
import { parseIds } from './pointer-ranking.ts';
import { keepsSideLists } from './side-lists.ts';
import { extraDocumentEntities } from '../extensions/index.ts';

export const REMOVE_PAGE = 2000;
export const GENERATION = 20_000;
export const WRITE_BATCH = 500;

const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Two ascending, duplicate-free lists merged into one (same order as `[...new Set(a.concat(b))].sort()`). */
export function mergeSortedIds(a: string[], b: string[]): string[] {
  if (!strictlyAscending(a)) return [...new Set([...a, ...b])].sort();
  const out: string[] = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] < b[j]) out.push(a[i++]);
    else if (a[i] > b[j]) out.push(b[j++]);
    else { out.push(a[i++]); j++; }
  }
  while (i < a.length) out.push(a[i++]);
  while (j < b.length) out.push(b[j++]);
  return out;
}

function strictlyAscending(ids: string[]): boolean {
  for (let i = 1; i < ids.length; i++) if (!(ids[i - 1] < ids[i])) return false;
  return true;
}

const sortedUnique = (ids: string[]): string[] => [...new Set(ids)].sort();

/** Drop `remove` from every pointer row of the tenant, one keyset-paged pass. */
async function removeOnce(sqlite: Database, tenant: string, remove: Set<string>): Promise<void> {
  if (remove.size === 0) return;
  const page = sqlite.prepare('SELECT id, doc_ids FROM oracle_pointer_index WHERE tenant_id = ? AND id > ? ORDER BY id LIMIT ?');
  const del = sqlite.prepare('DELETE FROM oracle_pointer_index WHERE id = ?');
  const upd = sqlite.prepare('UPDATE oracle_pointer_index SET doc_ids = ?, updated_at = ? WHERE id = ?');
  const now = Date.now();
  const removeFrom = sqlite.transaction((after: string) => {
    const rows = page.all(tenant, after, REMOVE_PAGE) as Array<{ id: string; doc_ids: string }>;
    for (const row of rows) {
      const existing = parseIds(row.doc_ids);
      const next = existing.filter((id) => !remove.has(id));
      if (next.length === 0) del.run(row.id);
      else if (next.length !== existing.length) upd.run(JSON.stringify(next), now, row.id);
    }
    return rows;
  });
  for (let after = '';;) {
    const rows = removeFrom.immediate(after); // read as a writer: a list read before would be written over what another process added since
    if (rows.length < REMOVE_PAGE) return;
    after = rows[rows.length - 1].id;
    await yieldToEventLoop();
  }
}

/** The new documents of one generation per pointer row, each list ascending and duplicate-free. */
function collectAdds(sqlite: Database, tenant: string, inputs: PointerInput[]): Map<string, { kind: string; key: string; ids: string[] }> {
  const adds = new Map<string, { kind: string; key: string; ids: string[] }>();
  for (const input of inputs) {
    for (const p of documentPointers({ ...input, extraEntities: input.extraEntities ?? extraDocumentEntities(sqlite, input.documentId, input.content) })) {
      const id = `${tenant}:${p.kind}:${p.key}`;
      const entry = adds.get(id) ?? { kind: p.kind, key: p.key, ids: [] };
      entry.ids.push(input.documentId);
      adds.set(id, entry);
    }
  }
  for (const entry of adds.values()) entry.ids = sortedUnique(entry.ids);
  return adds;
}

/**
 * Remove the pointers of `replacedIds` once, then add the pointers of every input. Never throws for a database
 * without the pointer table (the same tolerance as replaceDocumentPointersBatch).
 */
export async function replacePointersForRun(
  sqlite: Database, tenantId: string | undefined, inputs: PointerInput[], replacedIds: Iterable<string> = [],
): Promise<void> {
  if (inputs.length === 0 || !keepsSideLists()) return;
  const tenant = tenantId?.trim() || 'default';
  try {
    await removeOnce(sqlite, tenant, new Set(replacedIds));
    const read = sqlite.prepare('SELECT doc_ids FROM oracle_pointer_index WHERE id = ?');
    const write = sqlite.prepare(`INSERT INTO oracle_pointer_index (id, tenant_id, kind, key, doc_ids, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET doc_ids = excluded.doc_ids, updated_at = excluded.updated_at`);
    for (let g = 0; g < inputs.length; g += GENERATION) {
      const adds = [...collectAdds(sqlite, tenant, inputs.slice(g, g + GENERATION))];
      const now = Date.now();
      for (let k = 0; k < adds.length; k += WRITE_BATCH) {
        sqlite.transaction(() => {
          for (const [id, e] of adds.slice(k, k + WRITE_BATCH)) {
            const row = read.get(id) as { doc_ids: string } | null;
            write.run(id, tenant, e.kind, e.key, JSON.stringify(mergeSortedIds(parseIds(row?.doc_ids), e.ids)), now);
          }
        }).immediate(); // begun as a reader it would fail at once when another process wrote in between, however long it may wait
        await yieldToEventLoop();
      }
    }
  } catch (error) {
    if (!String(error instanceof Error ? error.message : error).includes('oracle_pointer_index')) throw error;
  }
}
