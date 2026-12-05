import { route } from '../route.ts';
import { approve } from './consolidation.ts';

export default route('POST /api/memory/consolidation/suggestions/:id/approve', (app, path) => app.post(path, ({ params, body, request, set }) => approve(params.id, body, request, set)));
