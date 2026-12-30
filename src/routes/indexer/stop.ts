import { setAbortFlag } from './start.ts';
import { route } from '../route.ts';

// Stops the run of the caller's own space (X-Oracle-Tenant); an admin stops another space's run by naming that space (#3388).
export default route('POST /api/indexer/stop', (app, path) => app.post(path, () => {
  setAbortFlag(true);
  return { stopped: true };
}, {
  detail: {
    tags: ['indexer'],
    summary: 'Stop running indexer job',
  },
}));
