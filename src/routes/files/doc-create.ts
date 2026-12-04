import { db, oracleDocuments, sqlite } from '../../db/index.ts';
import { tenantIdForWrite } from '../../middleware/tenant.ts';
import { replaceEntityLinks } from '../../search/entity-ranking.ts';
import { replaceDocumentPointers } from '../../search/pointer-index.ts';
import { FTS_DELETE_BY_ID } from '../../search/fts-lookup.ts';
import { ftsContent } from '../../search/fts-write.ts';
import { PostDocBody, tenantFilter } from './doc-model.ts';
import { route } from '../route.ts';

export default route('POST /api/doc', (app, path) => app.post(
  path,
  ({ body, set }) => {
    try {
      const data = (body ?? {}) as Record<string, any>;
      const now = Date.now();
      const id = typeof data.id === 'string' && data.id
        ? data.id
        : `${data.type}_${now}_${Math.random().toString(36).slice(2, 8)}`;

      const filter = tenantFilter('d');
      const existing = sqlite
        .prepare(`SELECT id FROM oracle_documents d WHERE d.id = ? ${filter.clause}`)
        .get(id, ...filter.params);
      if (existing) {
        set.status = 409;
        return { error: `Document already exists: ${id}` };
      }

      const conceptsArr: string[] = Array.isArray(data.concepts)
        ? Array.from(new Set(data.concepts.filter((c: any) => typeof c === 'string' && c).map((c: string) => c.toLowerCase())))
        : [];

      const tenantId = tenantIdForWrite();
      db.insert(oracleDocuments).values({
        id,
        tenantId,
        type: data.type,
        sourceFile: data.source_file ?? `imported/${id}.md`,
        concepts: JSON.stringify(conceptsArr),
        createdAt: now,
        updatedAt: now,
        indexedAt: now,
        project: typeof data.project === 'string' ? data.project.toLowerCase() : null,
        createdBy: 'import-obsidian',
      }).run();

      sqlite.prepare(FTS_DELETE_BY_ID).run(id);
      sqlite
        .prepare(`INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)`)
        .run(id, ftsContent(sqlite, id, data.content), conceptsArr.join(' '));
      replaceEntityLinks(sqlite, {
        documentId: id,
        tenantId,
        content: data.content,
        concepts: conceptsArr,
        now,
      });
      replaceDocumentPointers(sqlite, {
        documentId: id,
        tenantId,
        content: data.content,
        concepts: conceptsArr,
        timestamp: now,
      });

      return { ok: true, id };
    } catch (e: any) {
      if (String(e?.message ?? '').includes('UNIQUE constraint failed: oracle_documents.id')) {
        set.status = 409;
        return { error: 'Document id unavailable' };
      }
      set.status = 500;
      return { error: e.message };
    }
  },
  {
    body: PostDocBody,
    detail: {
      tags: ['files'],
      menu: { group: 'hidden' },
      summary: 'Create a new doc — for Obsidian round-trip --create-new',
    },
  },
));
