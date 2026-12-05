import { route } from '../route.ts';
import { jobManager, progressResponse, type ExportJobOptions } from './job-progress.ts';

export default route('GET /api/export/progress/:jobId', (app, path, options: ExportJobOptions = {}) => {
  const manager = jobManager(options);
  return app.get(path, ({ params, set }) => progressResponse(manager, params.jobId, set), {
    detail: {
      tags: ['export'],
      summary: 'SSE stream of export job progress',
    },
  });
});
