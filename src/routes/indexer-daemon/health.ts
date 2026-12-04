import { jobsByStatus } from '../../indexer/jobs.ts';
import { route } from '../route.ts';
import { NO_DEPS, type DaemonApiDeps } from './deps.ts';

export default route('GET /health', (app, path, deps: DaemonApiDeps = NO_DEPS) => app.get(path, () => {
  const counts = jobsByStatus(deps.db);
  const queueDepth: Record<string, number> = {};
  for (const row of counts) {
    if (row.status === 'pending' || row.status === 'claimed') {
      queueDepth[row.model_key] = (queueDepth[row.model_key] || 0) + row.count;
    }
  }
  return {
    status: 'ok',
    service: 'arra-indexer',
    shutting_down: deps.isShuttingDown(),
    queue_depth: queueDepth,
    models: Object.keys(deps.models),
  };
}));
