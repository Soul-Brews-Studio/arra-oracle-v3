import { route } from '../route.ts';
import { MorningTapeQuery, parseMemoryLimit } from './model.ts';
import { buildMorningTape } from './morning-tape.ts';
import { memoryDeps, type MemoryRouteOptions } from './options.ts';

export default route('GET /api/memory/morning-tape', (app, path, options: MemoryRouteOptions = {}) => {
  const { store } = memoryDeps(options);
  return app.get(path, ({ query }) => {
    const limit = parseMemoryLimit(query.limit, 8, 25);
    const tape = buildMorningTape(store.recall('', limit));
    if (query.format === 'markdown' || query.format === 'md') {
      return new Response(tape.markdown, { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
    }
    return tape;
  }, {
    query: MorningTapeQuery,
    detail: { tags: ['memory'], menu: { group: 'hidden' }, summary: 'Render a two-minute morning recovery tape from persisted memories' },
  });
});
