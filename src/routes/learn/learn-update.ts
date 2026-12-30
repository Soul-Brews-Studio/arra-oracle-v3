import { route } from '../route.ts';
import { sqlite } from '@/db/index.ts';
import { writeNoteVectorIfSearched } from '@/learn/note-vector.ts';
import { UpdateBody, updateLearning, type LearnUpdateBody } from './crud.ts';

export default route('PUT /api/learn/:id', (app, path) => app.put(path, async ({ params, body, set, request }) => {
  const result = updateLearning(params.id, body as LearnUpdateBody, request);
  set.status = result.status;
  if (result.status === 200 && (body as LearnUpdateBody).pattern?.trim()) await writeNoteVectorIfSearched(sqlite, params.id, { changed: true });
  return result.body;
}, { body: UpdateBody, detail: { tags: ['knowledge'], menu: { group: 'hidden' }, summary: 'Update a learning' } }));
