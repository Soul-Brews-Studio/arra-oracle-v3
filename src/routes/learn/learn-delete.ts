import { route } from '../route.ts';
import { softDeleteLearning } from './crud.ts';

export default route('DELETE /api/learn/:id', (app, path) => app.delete(path, ({ params, set, request }) => {
  const result = softDeleteLearning(params.id, request);
  set.status = result.status;
  return result.body;
}, { detail: { tags: ['knowledge'], menu: { group: 'hidden' }, summary: 'Soft-delete a learning' } }));
