// The default space asks for a token too. Health is open to all then, so the refusal comes with the first read of the page behind the gate.
import { server, tab } from './studio-page';
import './mode-kit';
import { mount } from './dom-kit';
import { act } from 'react';
import { expect, test } from 'bun:test';
import { getTenantToken } from '@ui-oracle/shared-ui';
import { BackendGate } from '../BackendGate';

test('the notice comes with the first refused read, and the token that is typed there is kept and the page loaded again', async () => {
  server.answer = (path) => (path === '/api/health' ? Response.json({ status: 'ok' }) : Response.json({ success: false, error: 'tenant token required' }, { status: 400 }));
  const studio = await mount(<BackendGate><p>made-up page</p></BackendGate>);
  expect(studio.text()).toBe('made-up page');
  await act(async () => { await fetch('/api/settings'); });
  expect(studio.text()).toContain('This server asks for a token');
  expect(studio.text()).not.toContain('made-up page');
  await studio.send(' made-up-token ');
  expect([getTenantToken(), tab.reloads]).toEqual(['made-up-token', 1]);
  await studio.unmount();
});
