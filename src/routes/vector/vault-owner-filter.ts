/**
 * A vault file has no space of its own: its id comes from the path, the same id the default space's row uses. A run for one space
 * must therefore keep only the vault docs whose oracle_documents row belongs to that space, or it would upsert (delete + add by id)
 * over another space's vector and stamp it with the wrong tenant_id (#3388). A doc with no row yet is the default space's to index;
 * a named space owns only what it has rows for.
 * The indexer stores one row per chunk id (`<id>__chunk_N`) and no base row for a document of several chunks, so a chunk is
 * looked up under its own id first and under its base id second: its own row wins.
 */
import { Database } from 'bun:sqlite';
import { withBusyTimeout } from '@/db/busy-timeout.ts';
import type { VectorDocument } from '@/vector/types.ts';

const baseId = (id: string) => id.replace(/__chunk_\d+$/, '');

export function keepOwnVaultDocs(docs: VectorDocument[], dbPath: string, tenantId: string): VectorDocument[] {
  let sqlite: Database | undefined;
  const owner = new Map<string, string>();
  try {
    sqlite = withBusyTimeout(new Database(dbPath, { readonly: true }));
    const bases = [...new Set(docs.flatMap((doc) => [doc.id, baseId(doc.id)]))];
    for (let i = 0; i < bases.length; i += 500) {
      const slice = bases.slice(i, i + 500);
      const rows = sqlite.prepare(`SELECT id, tenant_id FROM oracle_documents WHERE id IN (${slice.map(() => '?').join(',')})`).all(...slice) as Array<{ id: string; tenant_id: string }>;
      for (const row of rows) owner.set(row.id, row.tenant_id);
    }
  } catch {
    // No readable database or no tenant column (from before tenants): only the default space may index, everything is its own.
    return tenantId === 'default' ? docs : [];
  } finally {
    sqlite?.close();
  }
  return docs.filter((doc) => {
    const held = owner.get(doc.id) ?? owner.get(baseId(doc.id));
    return held === undefined ? tenantId === 'default' : held === tenantId;
  });
}
