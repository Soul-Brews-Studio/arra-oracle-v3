import { lensStatus } from '../../sessions/lens.ts';
import { route } from '../route.ts';
import { TZ_NOTE } from './model.ts';

/** Is the corpus mounted at all, and how big is it? Lets the UI render a real empty state. */
export default route('GET /api/lens/status', (app, path) => app.get(path, () => {
  const status = lensStatus();
  return { ...status, note: status.available ? TZ_NOTE : undefined };
}));
