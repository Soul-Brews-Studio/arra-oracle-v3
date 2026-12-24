// A page that throws while it is drawn: the menu around it stays, the card says what went wrong, and another page is drawn again.
import { tab } from './studio-page';
import './mode-kit';
import { mount } from './dom-kit';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { useNavigate } from 'react-router-dom';
import { activeOrigin } from '@ui-oracle/shared-ui';
import { PageBoundary } from '../PageBoundary';

const real = console.error;
let logged: unknown[][] = [];
beforeEach(() => { logged = []; console.error = (...words: unknown[]) => { logged.push(words); }; });
afterEach(() => { console.error = real; });

let broken = true;
function Page() {
  if (broken) throw new TypeError('made-up fault');
  return <p>made-up page</p>;
}
function Studio() {
  const go = useNavigate();
  return <><button type="button" onClick={() => go('/other')}>Menu</button><PageBoundary><Page /></PageBoundary></>;
}

test('the card has the reason, the menu stays, and going elsewhere draws again', async () => {
  const studio = await mount(<Studio />, '/one');
  expect(studio.text()).toContain('Menu');
  expect(studio.text()).toContain('made-up fault');
  expect(logged.some((words) => words[0] === 'a page could not be drawn:' && String(words[1]).includes('made-up fault'))).toBe(true);
  localStorage.setItem(`arra-tenant@${activeOrigin}`, 'maple'); // what another tab chose
  await studio.press('Load it again');
  expect([tab.reloads, tab.stand]).toEqual([1, `${activeOrigin}\n\n`]); // this page stands in the default space
  await studio.press('Menu');
  expect(studio.text()).toContain('made-up fault'); // the next page may be broken too
  broken = false;
  await studio.press('Menu');
  expect(studio.text()).toBe('Menumade-up page');
  await studio.unmount();
});
