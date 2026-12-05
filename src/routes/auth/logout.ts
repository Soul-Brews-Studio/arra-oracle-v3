import { SESSION_COOKIE_NAME } from './session.ts';
import { route } from '../route.ts';

export default route('POST /api/auth/logout', (app, path) => app.post(path, ({ cookie }) => {
  cookie[SESSION_COOKIE_NAME].set({
    value: '',
    expires: new Date(0),
    maxAge: 0,
    path: '/',
  });
  return { success: true };
}, {
  detail: {
    tags: ['auth'],
    menu: { group: 'hidden' },
    summary: 'Clear session cookie',
  },
}));
