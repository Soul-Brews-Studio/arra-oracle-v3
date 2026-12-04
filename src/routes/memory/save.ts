import { route } from '../route.ts';
import { SaveMemoryBody } from './model.ts';
import type { MemoryInput } from './store.ts';
import { memoryDeps, type MemoryRouteOptions } from './options.ts';

export default route('POST /api/memory/save', (app, path, options: MemoryRouteOptions = {}) => {
  const { store, vectorIndex } = memoryDeps(options);
  return app.post(path, async ({ body, set }) => {
    try {
      const memory = store.save(body as MemoryInput);
      const vector = await vectorIndex.index(memory);
      return { success: true, memory, vector };
    } catch (error) {
      set.status = 400;
      return { success: false, error: error instanceof Error ? error.message : 'failed to save memory' };
    }
  }, {
    body: SaveMemoryBody,
    detail: { tags: ['memory'], menu: { group: 'hidden' }, summary: 'Save a persisted memory' },
  });
});
