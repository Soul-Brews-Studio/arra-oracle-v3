import { route } from '../route.ts';
import { jobManager, type ExportJobOptions } from './job-progress.ts';

export default route('GET /api/export/:id', (app, path, options: ExportJobOptions = {}) => {
  const manager = jobManager(options);
  return app.get(path, ({ params, set }) => {
    const job = manager.get(params.id);
    if (!job) {
      set.status = 404;
      return { error: 'Export job not found', id: params.id };
    }
    return { job };
  }, {
    detail: {
      tags: ['export'],
      summary: 'Read export job status',
    },
  });
});
