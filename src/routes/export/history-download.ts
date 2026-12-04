import { readFile } from 'node:fs/promises';
import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, exportJobs } from '../../db/index.ts';
import { route } from '../route.ts';
import { canReadTenantResource } from './tenant.ts';
import { artifactPath, oracleV2ContentType, oracleV2Extension, safeName } from './history-artifact.ts';

export default route('GET /api/export/history/:jobId/download', (app, path) => app.get(path, async ({ params, set }) => {
  const job = db.select().from(exportJobs).where(eq(exportJobs.id, params.jobId)).get();
  if (!job || !canReadTenantResource(job.tenantId)) {
    set.status = 404;
    return { error: 'Export artifact not found', id: params.jobId };
  }
  const filename = `${safeName(job.collection)}-${job.id}.${oracleV2Extension(job.format)}`;
  try {
    return new Response(await readFile(artifactPath(job)), {
      headers: {
        'Content-Type': oracleV2ContentType(job.format),
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch {
    set.status = 404;
    return { error: 'Export artifact file not found', id: params.jobId };
  }
}, {
  params: t.Object({ jobId: t.String() }),
  detail: {
    tags: ['export'],
    menu: { group: 'hidden' },
    summary: 'Download a legacy Oracle v2 export artifact',
  },
}));
