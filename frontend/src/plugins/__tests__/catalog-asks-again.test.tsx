// The plugin list decides what a plugin's page is. One bad answer while the server restarts must not leave that page waiting for ever.
import { answers, asked, mount } from '../../pages/__tests__/trouble-kit';
import { afterEach, expect, test } from 'bun:test';
import { useCatalog } from '../catalog';

const real = globalThis.setTimeout;
afterEach(() => { globalThis.setTimeout = real; });
const Names = () => <p>{[...(useCatalog()?.keys() ?? ['waiting'])].join()}</p>;
const reads = () => asked.filter((path) => path === '/api/plugins/catalog').length;

test('while a page waits it is asked for again, and no longer when nobody waits', async () => {
  const later: Array<() => void> = [];
  globalThis.setTimeout = ((run: () => void, ms?: number) => (ms === 5000 ? later.push(run) : real(run, ms))) as unknown as typeof setTimeout;
  const page = await mount(<Names />);
  expect([page.text(), reads(), later.length]).toEqual(['waiting', 1, 1]);
  await page.unmount();
  later.shift()!();
  expect(reads()).toBe(1); // the page is gone: nobody asks
  const next = await mount(<Names />);
  expect([next.text(), reads(), later.length]).toEqual(['waiting', 2, 1]);
  answers['/api/plugins/catalog'] = () => Response.json({ plugins: [{ name: 'made-up' }] });
  later.shift()!();
  await new Promise((done) => real(done, 30));
  expect([next.text(), reads(), later.length]).toEqual(['made-up', 3, 0]);
  await next.unmount();
});
