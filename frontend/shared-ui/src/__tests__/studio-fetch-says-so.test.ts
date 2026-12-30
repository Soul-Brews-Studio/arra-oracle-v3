// A login opens a closed read only for a request that carries this header (src/connect/cross-site.ts), so a plugin page with a plain fetch gets it too.
import { expect, test } from 'bun:test';
import { STUDIO_FETCH } from '../../../../src/connect/cross-site.ts';

const seen: Array<[url: string, mark: string | null]> = [];
const headersOf = (input: RequestInfo | URL, init?: RequestInit) => new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
const page = {
  location: new URL('http://box.test:47778/sessions'), localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
  fetch: async (input: RequestInfo | URL, init?: RequestInit) => { seen.push([input instanceof Request ? input.url : String(input), headersOf(input, init).get(STUDIO_FETCH.name)]); return new Response('{}'); },
};
Object.assign(globalThis, { window: page, localStorage: page.localStorage });
await import('../space'); // installs itself

test('every request to this server says so, however the page wrote it; nobody else is told', async () => {
  const fetch = page.fetch as (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  seen.length = 0;
  await fetch('/api/lens/sessions?limit=20');
  await fetch('/api/plugins/skills/list', { method: 'HEAD', headers: { accept: 'application/json' } });
  await fetch(new Request('http://box.test:47778/api/lens/sessions/abc'));
  await fetch('https://elsewhere.test/api/lens/sessions');
  await fetch('/sessions.css');
  expect(seen.map(([, mark]) => mark)).toEqual([STUDIO_FETCH.value, STUDIO_FETCH.value, STUDIO_FETCH.value, null, null]);
});
