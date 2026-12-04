import { route } from '../route.ts';
import { parseMemoryLimit } from './model.ts';
import { pendingResponse } from './consolidation.ts';

export default route('GET /api/memory/consolidation/suggestions', (app, path) => app.get(path, ({ query }) => pendingResponse(parseMemoryLimit(query.limit, 50, 1000))));
