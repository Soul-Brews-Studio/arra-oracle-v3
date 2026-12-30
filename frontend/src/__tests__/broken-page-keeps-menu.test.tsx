// A page that throws while it is drawn takes itself away, not Studio: the frame with the menu stays. A page once drew an error as numbers, and Studio was white.
import '../components/__tests__/studio-page';
import '../components/__tests__/mode-kit';
import { mount } from '../components/__tests__/dom-kit';
import { expect, spyOn, test } from 'bun:test';
import { StandaloneChrome } from '../App';
import { AuthProvider } from '../contexts/AuthContext';

(globalThis as Record<string, unknown>).WebSocket = undefined; // the header's live line needs none here
const Broken = (): never => { throw new Error('made-up trouble'); };
const studio = (page: React.ReactNode) => mount(<AuthProvider><StandaloneChrome header>{page}</StandaloneChrome></AuthProvider>);

test('the reason stands where the page was, inside the frame', async () => {
  const said = spyOn(console, 'error').mockImplementation(() => {});
  const frame = await studio(<p>made-up page</p>);
  const menu = frame.text().replace('made-up page', '');
  expect(menu.length).toBeGreaterThan(20);
  await frame.unmount();
  const broken = await studio(<Broken />);
  expect(broken.text()).toContain('This page could not be drawnmade-up trouble');
  expect(broken.text().replace('This page could not be drawnmade-up troubleLoad it again', '')).toBe(menu);
  await broken.unmount();
  said.mockRestore();
});
