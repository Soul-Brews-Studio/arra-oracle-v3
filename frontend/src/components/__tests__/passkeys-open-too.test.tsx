// Settings: before a sign-in is switched on the page shows the passkeys there are, for each of them opens it too. Nothing is saved until that is answered;
// without a passkey nothing is asked, and a list that cannot be read is said.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { dialog, mount } from './dom-kit';
import { AuthProvider } from '../../contexts/AuthContext';
import { resetIsAdmin } from '../../hooks/useIsAdmin';
import { Settings } from '../../pages/Settings';
import { PasskeysCard } from '../PasskeysCard';
import { PasskeysOpenToo } from '../PasskeysOpenToo';
import type { Passkey } from '../../api/passkey';

const key = (id: string, label: string, rpId: string): Passkey => ({ id, label, rpId, deviceType: 'multiDevice', backedUp: true, createdAt: '2026-05-04T12:00:00.000Z', lastUsedAt: null });
const KEYS = [key('a', 'Made-up laptop', 'box.example.test'), key('b', 'Made-up phone', 'localhost')];
const MADE = new Date('2026-05-04T12:00:00.000Z').toLocaleDateString(), SENTENCE = 'Passkeys made before the sign-in is switched on open it too';

const real = globalThis.fetch;
let list: () => Response, saved: unknown[];
beforeEach(() => {
  saved = []; list = () => Response.json({ success: true, rpId: 'localhost', passkeys: KEYS });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input instanceof Request ? input.url : input).replace(/^https?:\/\/[^/]+/, '').replace('/api/v1/', '/api/');
    if (path === '/api/auth/passkeys') return list();
    if (init?.method === 'POST') { saved.push([path, JSON.parse(String(init.body))]); return Response.json({ success: true }); }
    if (path === '/api/settings') return Response.json({ authEnabled: false, localBypass: true, hasPassword: true });
    if (path === '/api/connect/me') return Response.json({ storeAdmin: true });
    return Response.json({ authenticated: true, authEnabled: false, hasPassword: true, localBypass: true, isLocal: true });
  }) as typeof fetch;
  resetIsAdmin();
});
afterEach(() => { globalThis.fetch = real; resetIsAdmin(); });
const open = () => mount(<AuthProvider><Settings /></AuthProvider>, '/settings');
const ON = [['/api/settings', { authEnabled: true }]];

test('each passkey with its name, its host and the day it was made', () => {
  const markup = draw(<PasskeysOpenToo keys={KEYS} />);
  for (const words of [SENTENCE, 'Made-up laptop', 'box.example.test', 'Made-up phone', 'localhost', MADE, 'master token']) expect(markup).toContain(words);
});

test('the switch shows them first and saves only after a yes', async () => {
  const page = await open();
  await page.press('Disabled');
  expect([dialog.text().includes(SENTENCE), dialog.text().includes('Made-up phone'), saved]).toEqual([true, true, []]);
  await dialog.press('Cancel');
  expect([dialog.text(), saved]).toEqual(['', []]);
  await page.press('Disabled');
  await dialog.press('Switch it on');
  expect([dialog.text(), saved]).toEqual(['', ON]);
  await page.unmount();
});

test('no passkey: no extra text, saved at once', async () => {
  list = () => Response.json({ success: true, rpId: 'localhost', passkeys: [] });
  const page = await open();
  await page.press('Disabled');
  expect([dialog.text(), saved]).toEqual(['', ON]);
  await page.unmount();
});

test('a list that cannot be read is said, not taken for none', async () => {
  const page = await open();
  for (const answer of [() => Response.json({ error: 'made-up refusal' }, { status: 403 }), () => Response.json({}, { status: 500 }), () => { throw new Error('made-up refusal'); }]) {
    list = answer;
    await page.press('Disabled');
    expect([dialog.text().includes(SENTENCE), dialog.text().includes('could not be read'), saved]).toEqual([true, true, []]);
    await dialog.press('Cancel');
  }
  await page.unmount();
});

test('the passkey section has the field for the code and says where the code is, for an admin with a passkey as well', async () => {
  const g = globalThis as Record<string, any>, { PublicKeyCredential } = g, { isSecureContext } = g.window;
  g.PublicKeyCredential = function made() {}; g.window.isSecureContext = true;
  try {
    for (const admin of [true, false]) {
      expect(draw(<PasskeysCard admin={admin} />)).toContain('placeholder="Setup code (8 digits)"');
      const card = await mount(<PasskeysCard admin={admin} />);
      expect([admin, card.text().includes('Made-up phone'), card.text().includes('/api/v1/auth/passkey/setup-code')]).toEqual([admin, true, true]);
      await card.unmount();
    }
  } finally { g.PublicKeyCredential = PublicKeyCredential; g.window.isSecureContext = isSecureContext; }
});
