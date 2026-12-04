import { route } from '../route.ts';
import { base, bodyKeys } from './model.ts';

export default route('POST /api/capture', (app, path) => app.post(path, ({ body }) => ({
  ...base('compat-stub'),
  captured: false,
  accepted: true,
  fields: bodyKeys(body),
  message: 'Capture compatibility stub accepted the request.',
}), {
  detail: {
    tags: ['system'],
    menu: { group: 'hidden' },
    summary: 'Old Studio capture compatibility stub',
  },
}));
