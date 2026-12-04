/**
 * GET /api/vector/export — stream a vector collection in a registered format.
 */

import { t } from 'elysia';
import { getVectorStoreByModel } from '../../vector/factory.ts';
import { availableExportFormats, exportFormatInfo, getExportFormat } from '../../vector/export-formats.ts';
import { route } from '../route.ts';
import { closeStore, DEFAULT_EXPORT_LIMIT, errorStatus, resolveExportCollection, type VectorExportDeps } from './export-model.ts';

export default route('GET /api/vector/export', (app, path, deps: VectorExportDeps = {}) => {
  const getStore = deps.getStore ?? getVectorStoreByModel;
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
      const dump = await store.getAllEmbeddings(limit);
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
