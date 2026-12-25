import { route } from '../route.ts';
import { sqlite } from '@/db/index.ts';
import { writeNoteVectorIfSearched } from '@/learn/note-vector.ts';
import { viaMcp } from './tier.ts';
import { CreateBody, createLearning, type LearnCreateBody } from './crud.ts';

export default route('POST /api/learn', (app, path) => app.post(path, async ({ body, set, request }) => {
  const result = createLearning(body as LearnCreateBody, viaMcp(request), request);
  set.status = result.status;
  const { id } = result.body as { id?: string };
  if (result.status !== 200 || !id) return result.body; // refused, nothing was stored
  const { embedding } = await writeNoteVectorIfSearched(sqlite, id);
  return { ...result.body, embedding }; // `failed`: the note is stored and found by its words, not by its meaning
}, { body: CreateBody, detail: { tags: ['knowledge'], menu: { group: 'hidden' }, summary: 'Create a learning' } }));
