import { route } from '../route.ts';
import { reject } from './consolidation.ts';

export default route('POST /api/memory/consolidation/suggestions/:id/reject', (app, path) => app.post(path, ({ params, body, request, set }) => reject(params.id, body, request, set)));
