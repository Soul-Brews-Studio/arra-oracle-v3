import { route } from '../route.ts';
import { base, bodyKeys } from './model.ts';

export default route('POST /api/send', (app, path) => app.post(path, ({ body }) => ({
  ...base('compat-stub'),
  delivered: false,
  queued: false,
  accepted: true,
  fields: bodyKeys(body),
  message: 'Send compatibility stub accepted the request without forwarding.',
}), {
  detail: {
    tags: ['system'],
    menu: { group: 'hidden' },
    summary: 'Old Studio send compatibility stub',
  },
}));
