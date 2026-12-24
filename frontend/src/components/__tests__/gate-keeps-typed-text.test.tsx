// The space is refused while pages are open: the server has a new token, or another tab took this browser's away. What a person has typed stays.
import { server, tab } from './studio-page';
import './mode-kit';
import { mount } from './dom-kit';
import { act, useState } from 'react';
import { expect, test } from 'bun:test';
import { activeOrigin, setTenant } from '@ui-oracle/shared-ui';
import { BackendGate } from '../BackendGate';

function Note() {
  const [text, setText] = useState('');
  return <button type="button" onClick={() => setText('half a note')}>{text || 'type'}</button>;
}
const read = () => act(async () => { await fetch('/api/menu/layout'); });

test('the page stays, a line above it says why, and the line leaves when the space is open again', async () => {
  let open = true;
  setTenant('cedar');
  server.answer = () => (open ? Response.json({ status: 'ok' }) : Response.json({ success: false, error: 'tenant token required' }, { status: 400 }));
  const studio = await mount(<BackendGate><Note /></BackendGate>);
  await studio.press('type');
  await read();
  expect(studio.text()).toBe('half a note');
  open = false;
  await read();
  expect(studio.text()).toContain('"cedar" asks for a token');
  expect(studio.text()).toContain('Copy what you have typed');
  expect(studio.text()).toContain('half a note');
  expect(tab.reloads).toBe(0);
  localStorage.setItem(`arra-tenant@${activeOrigin}`, 'maple'); // what another tab chose
  await studio.press('Load it again');
  expect([tab.reloads, tab.stand]).toEqual([1, `${activeOrigin}\n\ncedar`]);
  open = true;
  await read();
  expect(studio.text()).toBe('half a note');
  await studio.unmount();
});

test('a server that comes back with a new token: one line, and it is the reason', async () => {
  setTenant('cedar');
  let health = () => Response.json({ error: 'made-up trouble' }, { status: 503 });
  server.answer = (path) => (path === '/api/health' ? health() : Response.json({}));
  const studio = await mount(<BackendGate><Note /></BackendGate>);
  await studio.press('type');
  await read();
  expect(studio.text()).toContain('answers with an error (503)');
  health = () => Response.json({ success: false, error: 'invalid tenant token' }, { status: 400 });
  await studio.press('Check now');
  expect(studio.text()).toContain('"cedar" asks for a token');
  expect(studio.text()).not.toContain('answers with an error');
  expect(studio.text()).toContain('half a note');
  await studio.unmount();
});
