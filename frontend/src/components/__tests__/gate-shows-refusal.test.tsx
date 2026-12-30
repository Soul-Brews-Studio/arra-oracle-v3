// The server keeps the chosen space to itself and answers 400 to every path: Studio says so in place of its pages, and gives the way back.
import { server, tab } from './studio-page';
import './mode-kit';
import { mount } from './dom-kit';
import { expect, spyOn, test } from 'bun:test';
import { getTenant, setTenant } from '@ui-oracle/shared-ui';
import { BackendGate } from '../BackendGate';

test('a refused space: the reason in place of the page, and one press back to the default space', async () => {
  setTenant('cedar');
  const asked: string[] = [];
  server.answer = (path, headers) => {
    asked.push(`${path} ${headers.get('X-Oracle-Tenant')}`);
    return headers.get('X-Oracle-Tenant') ? Response.json({ success: false, error: 'tenant token required' }, { status: 400 }) : Response.json({ status: 'ok' });
  };
  const every = spyOn(globalThis, 'setInterval');
  const studio = await mount(<BackendGate><p>made-up page</p></BackendGate>);
  expect([asked, every.mock.calls.length]).toEqual([['/api/health cedar'], 0]); // a refusal stands until the page is loaded again, so nobody asks every 5s
  every.mockRestore();
  expect(studio.text()).toContain('"cedar" asks for a token');
  for (const wrong of ['made-up page', 'is busy', 'answers with an error']) expect(studio.text()).not.toContain(wrong);
  expect([getTenant(), tab.reloads]).toEqual(['cedar', 0]); // never by itself: a note for the private space would land in the open one
  await studio.press('Open the default space');
  expect([getTenant(), tab.reloads]).toEqual(['', 1]);
  await studio.unmount();
});
