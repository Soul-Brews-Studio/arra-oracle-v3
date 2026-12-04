import { route } from '../route.ts';
import { exportCreateBody, normalizeExportRequest } from './model.ts';
import { jobManager, type ExportJobOptions } from './job-progress.ts';

export default route('POST /api/export', (app, path, options: ExportJobOptions = {}) => {
  const manager = jobManager(options);
  return app.post(path, ({ body, set }) => {
    set.status = 202;
    return { job: manager.create(normalizeExportRequest(body)) };
  }, {
    body: exportCreateBody,
    detail: {
      tags: ['export'],
      menu: { group: 'tools', order: 58 },
      summary: 'Start an asynchronous Oracle data export job',
    },
  });
});
