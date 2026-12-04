import { route } from '../route.ts';
import { NO_DEPS, type DaemonApiDeps } from './deps.ts';

export default route('POST /drain', (app, path, deps: DaemonApiDeps = NO_DEPS) => app.post(path, () => {
  deps.requestShutdown();
  return { status: 'draining' };
}));
