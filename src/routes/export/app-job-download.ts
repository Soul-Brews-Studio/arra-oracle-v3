import { t } from 'elysia';
import { readFile } from 'node:fs/promises';
import { route } from '../route.ts';
import { canReadTenantResource } from './tenant.ts';
import { appJobs } from './app.ts';

export default route('GET /api/export/app/download/:jobId', (app, path) => app.get(path, async ({ params, set }) => {
  const job = appJobs.get(params.jobId);
  if (!job || !canReadTenantResource(job.tenantId)) {
    set.status = 404;
    return { error: `Unknown export job: ${params.jobId}` };
  }
  return new Response(await readFile(job.filePath), {
    headers: { 'Content-Type': job.mimeType, 'Content-Disposition': `attachment; filename="${job.filename}"` },
  });
}, { params: t.Object({ jobId: t.String() }) }));
