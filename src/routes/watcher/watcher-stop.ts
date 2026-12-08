import { route } from '../route.ts';
import { safeWatcherCall, watcherService, type WatcherOptions } from './model.ts';

export default route('POST /api/watcher/stop', (app, path, options: WatcherOptions = {}) => {
  const service = watcherService(options);
  return app.post(path, ({ set }) => safeWatcherCall(set, () => service.stop()), {
    detail: { tags: ['watcher'], summary: 'Stop the ψ/learn file watcher daemon' },
  });
});
