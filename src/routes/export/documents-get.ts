import { t } from 'elysia';
import { route } from '../route.ts';
import { loadExportEngine, openConnection, readCollectionRows, type ExportCoreRoutesDeps } from './core.ts';

export default route('GET /api/export/documents/:collection', (app, path, deps: ExportCoreRoutesDeps = {}) => app.get(path, async ({ params, set }) => {
  const { connection, close } = openConnection(deps);
  try {
    if (params.collection === 'oracle_documents') {
      const { readOracleV2Documents } = await loadExportEngine();
      const documents = readOracleV2Documents(connection);
      return { collection: params.collection, count: documents.length, documents };
    }
    const rows = readCollectionRows(connection, params.collection);
    if (!rows) {
      set.status = 404;
      return { error: `Unknown export collection: ${params.collection}` };
    }
    return { collection: params.collection, count: rows.length, documents: rows };
  } finally {
    close?.();
  }
}, {
  params: t.Object({ collection: t.String() }),
  detail: { tags: ['export'], summary: 'Read exportable documents for one collection' },
}));
