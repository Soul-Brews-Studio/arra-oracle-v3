/**
 * GET /api/reflect — oracle's current self-reflection.
 */

import { isDbLockError, sqlite } from '@/db/index.ts';
import { parseConcepts } from '@/search/query.ts';
import { handleTenantReflect } from './tenant-search.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import { FTS_CONTENT_BY_ID } from '@/search/fts-lookup.ts';
import { route } from '../route.ts';
import { openRows } from '@/indexer/closed-notes.ts';

type ReflectRow = { id: string; type: string; source_file: string; concepts: string | null; content: string | null };

function randomOffset(total: number): number {
  return Math.floor(Math.random() * total);
}

/** No tenant header: the default tenant's notes only (#3313), never every tenant's. */
function handleGlobalReflect(): Record<string, unknown> {
  const tenantId = activeTenantId();
  try {
    const open = openRows(sqlite, 'oracle_documents');
    const count = sqlite.prepare(`
      SELECT COUNT(*) as total
      FROM oracle_documents
      WHERE type IN ('principle', 'learning') AND tenant_id = ?${open}
    `).get(tenantId) as { total: number } | undefined;
    const total = Number(count?.total ?? 0);
    if (total < 1) return { error: 'No documents found', fts_status: 'empty' };

    const doc = sqlite.prepare(`
      SELECT id, type, source_file, concepts
      FROM oracle_documents
      WHERE type IN ('principle', 'learning') AND tenant_id = ?${open}
      LIMIT 1 OFFSET ?
    `).get(tenantId, randomOffset(total)) as { id: string; type: string; source_file: string; concepts: string | null } | undefined;
    if (!doc) return { error: 'No documents found', fts_status: 'empty' };
    const fts = sqlite.prepare(FTS_CONTENT_BY_ID).get(doc.id) as { content: string } | undefined;
    const row: ReflectRow = { ...doc, content: fts?.content ?? null };

    if (!row) return { error: 'No documents found', fts_status: 'empty' };
    const base = {
      id: row.id,
      type: row.type,
      source_file: row.source_file,
      concepts: parseConcepts(row.concepts),
    };
    if (!row.content) {
      return { ...base, error: 'Document content not found in FTS index', fts_status: 'missing' };
    }
    return { ...base, content: row.content, fts_status: 'healthy' };
  } catch (err) {
    if (isDbLockError(err)) {
      return { id: null, type: 'principle', content: 'Oracle is indexing — please wait...', source_file: null, concepts: [], indexing: true };
    }
    throw err;
  }
}

export default route('GET /api/reflect', (app, path) => app.get(path, () => handleTenantReflect() ?? handleGlobalReflect(), {
  detail: {
    tags: ['search'],
    menu: { group: 'main', path: '/playground', order: 30 },
    summary: 'Oracle self-reflection snapshot',
  },
}));
