// The settings could not be read: the page says why, and does not offer to set a password as if there were none.
import { answers, mount } from './trouble-kit';
import { expect, test } from 'bun:test';
import { AuthProvider } from '../../contexts/AuthContext';
import { resetIsAdmin } from '../../hooks/useIsAdmin';
import { Settings } from '../Settings';

const page = () => { resetIsAdmin(); return mount(<AuthProvider><Settings /></AuthProvider>, '/settings'); };
const ADMIN = () => Response.json({ isAdmin: true, storeAdmin: true });

test('the password and the sign-in are there only when they were read', async () => {
  answers['/api/connect/me'] = ADMIN;
  const unread = await page();
  expect(unread.text()).toContain('Failed to load settings: /api/settings returned 503: made-up trouble');
  for (const wrong of ['No password is set', 'Set a password', 'Disabled']) expect(unread.text()).not.toContain(wrong);
  await unread.unmount();
  answers['/api/settings'] = () => Response.json({ authEnabled: false, localBypass: true, hasPassword: false });
  const read = await page();
  expect(read.text()).toContain('No password is set');
  await read.unmount();
});
