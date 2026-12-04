import { route } from '../route.ts';
import { toResponse } from './admin-model.ts';
import { CreateBody, insertMenuItem } from './crud-model.ts';

export default route('POST /api/menu', (app, path) => app.post(path, ({ body, set }) => {
  try {
    set.status = 201;
    return toResponse(insertMenuItem(body));
  } catch (err) {
    set.status = 409;
    return { error: (err as Error).message };
  }
}, { body: CreateBody, detail: { tags: ['menu'], summary: 'Create a menu item' } }));
