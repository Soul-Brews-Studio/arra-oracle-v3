import { route } from '../route.ts';
import { EXPORT_FORMATS } from './format.ts';
import { collectionSummary, openConnection, type ExportCoreRoutesDeps } from './core.ts';

export default route('GET /api/export/collections', (app, path, deps: ExportCoreRoutesDeps = {}) => app.get(path, () => {
  const { connection, close } = openConnection(deps);
  try {
    return {
      collections: collectionSummary(connection),
      formats: EXPORT_FORMATS,
      documents: { collection: 'oracle_documents', url: '/api/v1/export/documents/oracle_documents' },
    };
  } finally {
    close?.();
  }
}, {
  detail: { tags: ['export'], summary: 'List exportable database collections' },
}));
