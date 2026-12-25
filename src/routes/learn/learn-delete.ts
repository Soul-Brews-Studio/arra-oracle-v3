import { route } from '../route.ts';
import { dropNoteVector } from '@/learn/note-vector.ts';
import { softDeleteLearning } from './crud.ts';

export default route('DELETE /api/learn/:id', (app, path) => app.delete(path, async ({ params, set, request }) => {
  const result = softDeleteLearning(params.id, request);
  if (result.status === 200) await dropNoteVector(params.id);
  set.status = result.status;
  return result.body;
}, { detail: { tags: ['knowledge'], menu: { group: 'hidden' }, summary: 'Soft-delete a learning' } }));
