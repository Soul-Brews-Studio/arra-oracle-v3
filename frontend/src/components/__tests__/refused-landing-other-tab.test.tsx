// Two tabs show the notice. What one of them does makes the other's words old: it says "this browser has none" while the token is there.
import { tab } from './studio-page';
import './mode-kit';
import { mount } from './dom-kit';
import { expect, test } from 'bun:test';
import { activeOrigin, getTenantToken, setTenant, setTenantToken } from '@ui-oracle/shared-ui';
import { RefusedLanding } from '../RefusedLanding';

const kept = `arra-tenant@${activeOrigin}`;
const cedar = `${activeOrigin}\n\ncedar`;
const heard: Array<() => void> = [];
window.addEventListener = ((name: string, run: () => void) => { if (name === 'storage') heard.push(run); }) as typeof window.addEventListener;
const otherTabWrites = (write: () => void) => { write(); for (const run of heard) run(); };
const notice = (space: string) => mount(<RefusedLanding refusal={{ space, reason: 'no-token', words: '', late: false }} />);

test('it looks again when another tab saved the token or took it away, and not for anything else', async () => {
  setTenant('cedar');
  const page = await notice('cedar');
  otherTabWrites(() => {});
  otherTabWrites(() => localStorage.setItem(kept, 'maple')); // this page stands in cedar, whatever another one chooses
  expect(tab.reloads).toBe(0);
  otherTabWrites(() => setTenantToken('made-up-token'));
  expect([tab.reloads, tab.stand, localStorage.getItem(kept)]).toEqual([1, cedar, 'maple']); // nor does this tab choose for the other one
  await page.unmount();
  const wrong = await notice('cedar');
  otherTabWrites(() => setTenantToken(''));
  expect(tab.reloads).toBe(2);
  await wrong.unmount();
});

test('a token goes with the space in the title, and "Load it again" stays there, also when another tab has chosen another one since', async () => {
  Object.assign(tab, { reloads: 0, stand: null });
  setTenant('cedar');
  const page = await notice('cedar');
  localStorage.setItem(kept, 'maple');
  await page.send('made-up-token');
  expect([tab.stand, getTenantToken(), tab.reloads]).toEqual([cedar, 'made-up-token', 1]);
  tab.stand = null;
  await page.press('Load it again');
  expect([tab.stand, tab.reloads]).toEqual([cedar, 2]);
  await page.unmount();
});

test('the keyboard starts on the title, so a key that is still down opens nothing', async () => {
  const page = await notice('cedar');
  expect(document.activeElement?.nodeName).toBe('H1');
  expect(document.activeElement?.textContent).toBe('"cedar" asks for a token');
  await page.unmount();
});
