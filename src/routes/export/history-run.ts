import { randomUUID } from 'node:crypto';
import { tenantIdForWrite } from '../../middleware/tenant.ts';
import { route } from '../route.ts';
import { exportHistoryRunBody, type ExportHistoryJob } from './model.ts';
import { recordExportHistory } from './history-store.ts';
import { clean, downloadUrl, oracleV2ContentType, oracleV2Url, rememberDone, writeOracleV2Export } from './history-artifact.ts';

export default route('POST /api/export/run', (app, path) => app.post(path, async ({ body, set }) => {
  const collection = clean(body.collection);
  const format = clean(body.format);
  const status = clean(body.status ?? 'completed');
  if (!collection || !format || !status) {
    set.status = 400;
    return { error: 'collection, format, and status must be non-empty' };
  }

  const baseUrl = oracleV2Url(body);
  if (baseUrl && format !== 'json' && format !== 'markdown' && format !== 'csv') {
    set.status = 400;
    return { error: 'Oracle v2 export supports json, markdown, or csv format only', format };
  }

  const job: ExportHistoryJob = {
    id: randomUUID(),
    tenantId: tenantIdForWrite(),
    collection,
    format,
    timestamp: Date.now(),
    status,
  };
  recordExportHistory(job);

  if (baseUrl) {
    try {
      const artifact = await writeOracleV2Export(job, baseUrl);
      rememberDone(job, artifact);
      set.status = 201;
      return {
        job,
        artifact: {
          filePath: artifact.filePath,
          filename: artifact.filename,
          contentType: oracleV2ContentType(format),
          documentCount: artifact.documents.length,
          sizeBytes: artifact.sizeBytes,
          downloadUrl: downloadUrl(job.id),
        },
        collections: artifact.collections,
      };
    } catch (error) {
      set.status = 502;
      return { error: error instanceof Error ? error.message : String(error), job };
    }
  }

  set.status = 201;
  return { job };
}, {
  body: exportHistoryRunBody,
  detail: {
    tags: ['export'],
    menu: { group: 'hidden' },
    summary: 'Record an export job history entry',
  },
}));
