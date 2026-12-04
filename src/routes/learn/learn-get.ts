import { route } from '../route.ts';
import { responseRow, rowById } from './crud.ts';

export default route('GET /api/learn/:id', (app, path) => app.get(path, ({ params, set }) => {
  const row = rowById(params.id);
  if (!row) {
    set.status = 404;
    return { error: 'Learning not found' };
  }
  return responseRow(row);
}));
