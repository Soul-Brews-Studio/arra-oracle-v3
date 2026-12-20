import { sqlite } from '@/db/index.ts';
import { listView } from '@/content-types/api.ts';
import { route } from '../route.ts';

export default route('GET /api/content-types', (app, path) => app.get(path, () => listView(sqlite), {
  detail: { tags: ['memory'], summary: 'The content types (built-in and the owner\'s), each with its resolved fields, note count, owner and definition file; plus the errors of owner files that did not load' },
}));
