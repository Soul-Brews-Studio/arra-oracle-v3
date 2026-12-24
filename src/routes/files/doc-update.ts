import { db, oracleDocuments, sqlite } from '@/db/index.ts';
import { replaceEntityLinks } from '@/search/entity-ranking.ts';
import { replaceDocumentPointers } from '@/search/pointer-index.ts';
import { FTS_BY_ID, FTS_DELETE_BY_ID } from '@/search/fts-lookup.ts';
import { ftsContent } from '@/search/fts-write.ts';
import { docParams } from './model.ts';
import { docWhere, PatchDocBody, tenantFilter } from './doc-model.ts';
import { route } from '../route.ts';
import { openRows } from '@/indexer/closed-notes.ts';
import { changedByCaller, keepFirstWords } from '@/indexer/note-words.ts';
import { DEFAULT_TENANT_ID, readTenantId } from '@/middleware/tenant.ts';
import { showsSpaceCredential } from '@/server/index-run-rule.ts';
import { ownerWriteDenied } from '@/server/owner-write.ts';

export default route('PATCH /api/doc/:id', (app, path) => app.patch(
  path,
  ({ params, body, set, request }) => {
    try {
      // It replaces a note's search text in place and keeps no copy. The one client is the owner's `arra-cli import-obsidian`; a named space
      // that shows its own credential may do it to its own notes.
      const denied = ownerWriteDenied(request);
      const space = readTenantId() ?? DEFAULT_TENANT_ID;
      if (denied && (space === DEFAULT_TENANT_ID || !showsSpaceCredential(request.headers, space))) {
        set.status = denied.status;
        return { error: `Replacing the text of a note is for the owner of this server. ${denied.error}` };
      }

      const filter = tenantFilter('d');
      const existing = sqlite
        .prepare(`SELECT id FROM oracle_documents d WHERE d.id = ? ${filter.clause}${openRows(sqlite)}`)
        .get(params.id, ...filter.params) as { id: string } | undefined;
      if (!existing) {
        set.status = 404;
        return { error: 'Document not found' };
      }

      const data = (body ?? {}) as Record<string, any>;
      const now = Date.now();

      const patch: Record<string, any> = { updatedAt: now, indexedAt: now };
      if (Array.isArray(data.concepts)) {
        const dedup = Array.from(
          new Set(data.concepts.filter((c: any) => typeof c === 'string' && c).map((c: string) => c.toLowerCase())),
        );
        patch.concepts = JSON.stringify(dedup);
      }

      db.update(oracleDocuments).set(patch).where(docWhere(params.id)).run();

      if (typeof data.content === 'string') {
        const conceptsRow = sqlite
          .prepare(`SELECT concepts FROM oracle_documents d WHERE d.id = ? ${filter.clause}`)
          .get(params.id, ...filter.params) as { concepts: string };
        const conceptsArr: string[] = conceptsRow ? JSON.parse(conceptsRow.concepts || '[]') : [];
        keepFirstWords(sqlite, params.id);
        changedByCaller(sqlite, params.id, () => {
          sqlite.prepare(FTS_DELETE_BY_ID).run(params.id);
          sqlite
            .prepare(`INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)`)
            .run(params.id, ftsContent(sqlite, params.id, data.content), conceptsArr.join(' '));
        });
      }
      if (typeof data.content === 'string' || Array.isArray(data.concepts)) {
        const linkRow = sqlite.prepare(`
          SELECT d.tenant_id, d.concepts, f.content
          FROM oracle_documents d LEFT JOIN ${FTS_BY_ID} f ON d.id = f.id
          WHERE d.id = ? ${filter.clause}
        `).get(params.id, ...filter.params) as { tenant_id: string; concepts: string; content: string | null } | undefined;
        replaceEntityLinks(sqlite, {
          documentId: params.id,
          tenantId: linkRow?.tenant_id,
          content: linkRow?.content ?? '',
          concepts: linkRow?.concepts,
          now,
        });
        replaceDocumentPointers(sqlite, {
          documentId: params.id,
          tenantId: linkRow?.tenant_id,
          content: linkRow?.content ?? '',
          concepts: linkRow?.concepts,
          timestamp: now,
        });
      }

      return { ok: true, id: params.id };
    } catch (e: any) {
      set.status = 500;
      return { error: e.message };
    }
  },
  {
    params: docParams,
    body: PatchDocBody,
    detail: {
      tags: ['files'],
      menu: { group: 'hidden' },
      summary: 'Update a doc (content/concepts) — for Obsidian round-trip',
    },
  },
));
