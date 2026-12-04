import { route } from '../route.ts';
import { safeWatcherCall, watcherService, type WatcherOptions } from './model.ts';

export default route('GET /api/watcher/status', (app, path, options: WatcherOptions = {}) => {
  const service = watcherService(options);
  return app.get(path, ({ set }) => safeWatcherCall(set, () => service.status()), {
    detail: { tags: ['watcher'], summary: 'File watcher daemon status' },
  });
});
