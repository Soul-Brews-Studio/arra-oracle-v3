import { route } from '../route.ts';
import { UpdateBody, updateLearning, type LearnUpdateBody } from './crud.ts';

export default route('PUT /api/learn/:id', (app, path) => app.put(path, ({ params, body, set, request }) => {
  const result = updateLearning(params.id, body as LearnUpdateBody, request);
  set.status = result.status;
  return result.body;
}, { body: UpdateBody, detail: { tags: ['knowledge'], menu: { group: 'hidden' }, summary: 'Update a learning' } }));
