import { t } from 'elysia';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '../../config.ts';
import { route } from '../route.ts';
import { rememberExportProgress } from './progress.ts';
import { currentExportTenantId, tenantScopedOutputDir } from './tenant.ts';
import { recordExportHistory } from './history-store.ts';
import {
  APP_EXPORT_FORMATS, allCollections, appJobs, attachGraph, connectionFrom, extensionFor, formatRows, isExportFormat,
  loadExportTools, mimeType, safeName, selectRows, tableMap, type ExportAppDeps, type ExportJob,
} from './app.ts';

export default route('POST /api/export/app/run', (app, routePath, deps: ExportAppDeps = {}) => app.post(routePath, async ({ body, set }) => {
  const tools = await loadExportTools();
  const format = body.format ?? 'json';
  if (!isExportFormat(format)) {
    set.status = 400;
    return { error: 'Invalid format', format, formats: APP_EXPORT_FORMATS };
  }

  const connection = connectionFrom(deps);
  const tables = tableMap();
  const isGraph = body.collection === 'relationships';
  const table = tables.get(body.collection);
  if (!isGraph && !table) {
    set.status = 404;
    return { error: `Unknown export collection: ${body.collection}` };
  }

  const collections = body.includeGraph || isGraph ? await allCollections(connection, tools) : {};
  const relationships = body.includeGraph || isGraph ? tools.graphRelationships(collections) : [];
  const rows = isGraph ? relationships : tools.normalizeRecords(selectRows(connection, table!));
  if (!isGraph && rows.length === 0) {
    set.status = 404;
    return { error: 'Collection is empty', collection: body.collection };
  }
  const base = formatRows(body.collection, rows, format, tools);
  const content = !isGraph && body.includeGraph ? attachGraph(base, format, relationships) : base;
  const jobId = deps.idGenerator?.() ?? randomUUID();
  const tenantId = currentExportTenantId();
  const outputDir = tenantScopedOutputDir(deps.outputDir ?? path.join(ORACLE_DATA_DIR, 'export-app', 'http'));
  const filename = `${safeName(body.collection)}-${jobId}.${extensionFor(format, tools)}`;
  const filePath = path.join(outputDir, filename);
  await mkdir(outputDir, { recursive: true });
  await writeFile(filePath, content, 'utf8');
  const sizeBytes = new TextEncoder().encode(content).byteLength;
  const downloadUrl = `/api/v1/export/app/download/${jobId}`;

  const job: ExportJob = {
    jobId,
    tenantId,
    collection: body.collection,
    format,
    includeGraph: Boolean(body.includeGraph),
    filePath,
    filename,
    mimeType: mimeType(format),
    rowCount: rows.length,
    relationshipCount: relationships.length,
    sizeBytes,
    createdAt: (deps.now?.() ?? new Date()).toISOString(),
  };
  appJobs.set(jobId, job);
  recordExportHistory({ id: jobId, tenantId, collection: job.collection, format: job.format, timestamp: Date.parse(job.createdAt), status: 'completed' });
  rememberExportProgress({ id: jobId, jobId, tenantId, status: 'completed', progress: 100, updatedAt: job.createdAt, downloadUrl, filename, fileSizeEstimate: sizeBytes, sizeBytes });
  return { ...job, filePath: undefined, status: 'completed', progress: 100, downloadUrl };
}, {
  body: t.Object({ collection: t.String(), format: t.Optional(t.String()), includeGraph: t.Optional(t.Boolean()) }),
}));
