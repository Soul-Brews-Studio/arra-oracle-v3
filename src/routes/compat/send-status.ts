import { route } from '../route.ts';
import { base } from './model.ts';

export default route('GET /api/send', (app, path) => app.get(path, () => ({
  ...base('compat-stub'),
  status: 'available',
  delivered: false,
  queued: false,
}), {
  detail: {
    tags: ['system'],
    menu: { group: 'hidden' },
    summary: 'Old Studio send compatibility status',
  },
}));
