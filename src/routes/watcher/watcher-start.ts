import { route } from '../route.ts';
import { safeWatcherCall, watcherService, type WatcherOptions } from './model.ts';

export default route('POST /api/watcher/start', (app, path, options: WatcherOptions = {}) => {
  const service = watcherService(options);
  return app.post(path, ({ set }) => safeWatcherCall(set, () => service.start()), {
    detail: { tags: ['watcher'], summary: 'Start the ψ/learn file watcher daemon' },
  });
});
