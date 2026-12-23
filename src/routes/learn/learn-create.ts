import { route } from '../route.ts';
import { viaMcp } from './tier.ts';
import { CreateBody, createLearning, type LearnCreateBody } from './crud.ts';

export default route('POST /api/learn', (app, path) => app.post(path, ({ body, set, request }) => {
  const result = createLearning(body as LearnCreateBody, viaMcp(request), request);
  set.status = result.status;
  return result.body;
}, { body: CreateBody, detail: { tags: ['knowledge'], menu: { group: 'hidden' }, summary: 'Create a learning' } }));
