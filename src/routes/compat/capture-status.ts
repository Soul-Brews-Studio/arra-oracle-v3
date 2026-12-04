import { route } from '../route.ts';
import { base } from './model.ts';

export default route('GET /api/capture', (app, path) => app.get(path, () => ({
  ...base('compat-stub'),
  status: 'available',
  captured: false,
  captures: [],
  total: 0,
}), {
  detail: {
    tags: ['system'],
    menu: { group: 'hidden' },
    summary: 'Old Studio capture compatibility status',
  },
}));
