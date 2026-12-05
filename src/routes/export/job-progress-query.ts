import { route } from '../route.ts';
import { jobManager, progressResponse, queryText, type ExportJobOptions } from './job-progress.ts';

export default route('GET /api/export/progress', (app, path, options: ExportJobOptions = {}) => {
  const manager = jobManager(options);
  return app.get(path, ({ query, set }) => progressResponse(
    manager,
    queryText(query.jobId) || queryText(query.id),
    set,
  ), {
    detail: {
      tags: ['export'],
      summary: 'Stream export job progress with Server-Sent Events',
    },
  });
});
