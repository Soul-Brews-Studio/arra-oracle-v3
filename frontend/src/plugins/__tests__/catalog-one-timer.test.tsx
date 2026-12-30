// Pages come and go while the server fails, and each one asks for the plugin list. It is asked for again once, not once for every page that came by.
import { answers, asked, mount } from '../../pages/__tests__/trouble-kit';
import { afterEach, expect, test } from 'bun:test';
import { loadCatalog, useCatalog } from '../catalog';

const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
afterEach(() => { globalThis.setTimeout = real.set; globalThis.clearTimeout = real.clear; });
const Names = () => <p>{[...(useCatalog()?.keys() ?? ['waiting'])].join()}</p>;
const reads = () => asked.filter((path) => path === '/api/plugins/catalog').length;

test('one timer for all, and a late failure does not take a newer question away', async () => {
  const later = new Map<number, () => void>();
  let last = 1_000_000;
  globalThis.setTimeout = ((run: () => void, ms?: number) => { if (ms !== 5000) return real.set(run, ms); later.set(++last, run); return last; }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => { if (!later.delete(id)) real.clear(id); }) as unknown as typeof clearTimeout;
  for (let page = 0; page < 6; page += 1) await (await mount(<Names />)).unmount();
  expect([reads(), later.size]).toEqual([6, 1]);

  let answerOld!: (answer: Response) => void;
  answers['/api/plugins/catalog'] = () => new Promise<Response>((done) => { answerOld = done; }) as unknown as Response;
  const old = loadCatalog();
  answers['/api/plugins/catalog'] = () => Response.json({ plugins: [{ name: 'made-up' }] });
  await loadCatalog(true); // after a change: the newer one is answered first
  answerOld(Response.json({ error: 'made-up trouble' }, { status: 503 }));
  await old;
  const before = reads();
  const page = await mount(<Names />);
  expect([page.text(), reads()]).toEqual(['made-up', before]); // known: nobody asks again
  answers['/api/plugins/catalog'] = () => Response.json({ error: 'made-up trouble' }, { status: 503 });
  await loadCatalog(true); // a look again that fails keeps the list, and no timer runs for it
  expect([page.text(), later.size]).toEqual(['made-up', 0]);
  await page.unmount();
});
