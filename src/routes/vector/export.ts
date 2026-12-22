/**
 * GET /api/vector/export — stream a vector collection in a registered format.
 */

import { t } from 'elysia';
import { availableExportFormats, exportFormatInfo, getExportFormat } from '@/vector/export-formats.ts';
import { route } from '../route.ts';
<<<<<<< Updated upstream
import { closeStore, DEFAULT_EXPORT_LIMIT, errorStatus, ownStore, resolveExportCollection, tenantDump, type VectorExportDeps } from './export-model.ts';
=======
import { tenantFilterHits, type StoreKind } from './tenant-filter-hits.ts';
import { closeStore, DEFAULT_EXPORT_LIMIT, errorStatus, exportStoreKind, ownStore, resolveExportCollection, type VectorExportDeps } from './export-model.ts';
>>>>>>> Stashed changes

export default route('GET /api/vector/export', (app, path, deps: VectorExportDeps = {}) => {
  const getStore = deps.getStore ?? ownStore;
  return app.get(path, async ({ query, set }) => {
    const format = query.format || 'json';
    const formatter = getExportFormat(format);
    const info = exportFormatInfo(format);
    if (!formatter || !info) {
      set.status = 400;
      return { error: 'Invalid format', formats: availableExportFormats() };
    }

    const collection = resolveExportCollection(query.collection, deps);
    if (!collection) {
      set.status = 404;
      return { error: `Unknown vector collection: ${query.collection}` };
    }

    const store = getStore(collection.storeKey);
    try {
      await store.connect();
      await store.ensureCollection();
      if (!store.getAllEmbeddings) {
        set.status = 501;
        return { error: 'Vector collection export is not supported by this adapter' };
      }

      const stats = await store.getStats().catch(() => ({ count: 0 }));
      const limit = stats.count > 0 ? stats.count : DEFAULT_EXPORT_LIMIT;
<<<<<<< Updated upstream
      const dump = tenantDump(await store.getAllEmbeddings(limit), 'shared');
=======
      const dump = tenantDump(await store.getAllEmbeddings(limit), exportStoreKind(collection.storeKey, deps));
>>>>>>> Stashed changes
      const stream = formatter(dump);

      return new Response(stream, {
        headers: {
          'Content-Type': info.mimeType,
          'Content-Disposition': `attachment; filename="${collection.filename}.${info.extension}"`,
        },
      });
    } catch (error) {
      const status = errorStatus(error);
      set.status = status;
      const message = error instanceof Error ? error.message : String(error);
      const label = status === 501
        ? 'Vector collection export is not supported by this adapter'
        : 'Vector export failed';
      return { error: label, message };
    } finally {
      await closeStore(store);
    }
  }, {
    query: t.Object({
      collection: t.Optional(t.String()),
      format: t.Optional(t.String()),
    }),
    detail: {
      tags: ['vector'],
      menu: { group: 'tools', order: 57 },
      summary: 'Export a vector collection in a registered format',
    },
  });
});
<<<<<<< Updated upstream
=======

type Dump = { ids: string[]; embeddings: number[][]; metadatas: any[]; documents?: string[] };

/** Keep the rows this reader may see, ids/documents/embeddings/metadatas in step (#3383). */
function tenantDump(dump: Dump, kind: StoreKind): Dump {
  const rows = dump.ids.map((id, i) => i);
  const kept = tenantFilterHits(rows, (i) => dump.ids[i], (i) => dump.metadatas?.[i], kind);
  if (kept.length === rows.length) return dump;
  return {
    ...dump,
    ids: kept.map((i) => dump.ids[i]),
    embeddings: kept.map((i) => dump.embeddings[i]),
    metadatas: kept.map((i) => dump.metadatas?.[i]),
    ...(dump.documents ? { documents: kept.map((i) => dump.documents![i]) } : {}),
  };
}
>>>>>>> Stashed changes
