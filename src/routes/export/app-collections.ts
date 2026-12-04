import { route } from '../route.ts';
import { APP_EXPORT_FORMATS, connectionFrom, selectRows, tableMap, type ExportAppDeps } from './app.ts';

export default route('GET /api/export/app/collections', (app, path, deps: ExportAppDeps = {}) => app.get(path, async () => {
  const connection = connectionFrom(deps);
  const collections = [...tableMap()].map(([name, table]) => ({ name, rowCount: selectRows(connection, table).length }));
  return { collections, formats: APP_EXPORT_FORMATS, graph: { collection: 'relationships' } };
}));
