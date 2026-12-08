import { route } from '../route.ts';
import { clampLimit, clampOffset, listLearnEntries } from './list.ts';

export default route('GET /api/learn', (app, path) => app.get(
  path,
  ({ query }) => listLearnEntries(clampLimit(query?.limit), clampOffset(query?.offset)),
  {
    detail: {
      tags: ['knowledge'],
      menu: { group: 'main', label: 'Learn', order: 35 },
      summary: 'List learn entries (paginated)',
    },
  },
));
