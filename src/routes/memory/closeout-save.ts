import { route } from '../route.ts';
import { MemoryCloseoutBody } from './model.ts';
import { formatCloseoutMemory, type MemoryCloseoutInput } from './closeout.ts';
import { memoryDeps, type MemoryRouteOptions } from './options.ts';

export default route('POST /api/memory/closeout', (app, path, options: MemoryRouteOptions = {}) => {
  const { store, vectorIndex } = memoryDeps(options);
  return app.post(path, async ({ body, set }) => {
    try {
      const memory = store.save(formatCloseoutMemory(body as MemoryCloseoutInput));
      const vector = await vectorIndex.index(memory);
      return { success: true, memory, vector };
    } catch (error) {
      set.status = 400;
      return { success: false, error: error instanceof Error ? error.message : 'failed to close out memory' };
    }
  }, {
    body: MemoryCloseoutBody,
    detail: { tags: ['memory'], menu: { group: 'hidden' }, summary: 'Persist a Challenge 2 session close-out memory' },
  });
});
