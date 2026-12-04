import { t } from 'elysia';
import { route } from '../route.ts';
import {
  APP_EXPORT_FORMATS, allCollections, attachGraph, connectionFrom, extensionFor, formatRows, isExportFormat, loadExportTools,
  mimeType, safeName, selectRows, tableMap, truthy, type ExportAppDeps,
} from './app.ts';

export default route('GET /api/export/app', (app, path, deps: ExportAppDeps = {}) => app.get(path, async ({ query, set }) => {
  const tools = await loadExportTools();
  const format = query.format ?? 'json';
  if (!isExportFormat(format)) {
    set.status = 400;
    return { error: 'Invalid format', format, formats: APP_EXPORT_FORMATS };
  }

  const connection = connectionFrom(deps);
  const tables = tableMap();
  const isGraph = query.collection === 'relationships';
  const table = tables.get(query.collection);
  if (!isGraph && !table) {
    set.status = 404;
    return { error: `Unknown export collection: ${query.collection}` };
  }

  const includeGraph = truthy(query.includeGraph);
  const collections = includeGraph || isGraph ? await allCollections(connection, tools) : {};
  const relationships = includeGraph || isGraph ? tools.graphRelationships(collections) : [];
  const rows = isGraph ? relationships : tools.normalizeRecords(selectRows(connection, table!));
  if (!isGraph && rows.length === 0) {
    set.status = 404;
    return { error: 'Collection is empty', collection: query.collection };
  }

  const base = formatRows(query.collection, rows, format, tools);
  const content = !isGraph && includeGraph ? attachGraph(base, format, relationships) : base;
  const filename = `${safeName(query.collection)}.${extensionFor(format, tools)}`;
  return new Response(content, {
    headers: { 'Content-Type': mimeType(format), 'Content-Disposition': `attachment; filename="${filename}"` },
  });
}, {
  query: t.Object({ collection: t.String(), format: t.Optional(t.String()), includeGraph: t.Optional(t.String()), includeMetadata: t.Optional(t.String()) }),
}));
