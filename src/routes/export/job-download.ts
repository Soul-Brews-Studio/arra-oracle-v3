import { route } from '../route.ts';
import { jobManager, type ExportJobOptions } from './job-progress.ts';

export default route('GET /api/export/:id/download', (app, path, options: ExportJobOptions = {}) => {
  const manager = jobManager(options);
  return app.get(path, async ({ params, set }) => {
    const result = await manager.download(params.id);
    if (result.ok) return result.response;
    set.status = result.status;
    return result.body;
  }, {
    detail: {
      tags: ['export'],
      summary: 'Download a completed export artifact',
    },
  });
});
