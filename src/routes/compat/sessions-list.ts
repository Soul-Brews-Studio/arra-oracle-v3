import { route } from '../route.ts';
import { base, sessions } from './model.ts';

export default route('GET /api/sessions', (app, path) => app.get(path, () => {
  const rows = sessions();
  return { ...base('trace_log'), sessions: rows, total: rows.length };
}, {
  detail: {
    tags: ['sessions'],
    menu: { group: 'hidden' },
    summary: 'Old Studio session list compatibility endpoint',
  },
}));
