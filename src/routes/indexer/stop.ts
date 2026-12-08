import { setAbortFlag } from './start.ts';
import { route } from '../route.ts';

export default route('POST /api/indexer/stop', (app, path) => app.post(path, () => {
  setAbortFlag(true);
  return { stopped: true };
}, {
  detail: {
    tags: ['indexer'],
    summary: 'Stop running indexer job',
  },
}));
