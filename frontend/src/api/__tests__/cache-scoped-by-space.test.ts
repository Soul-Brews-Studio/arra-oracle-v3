// Studio's client cache keeps stats, lists and searches per space (X-Oracle-Tenant from the header's picker). Before, the
// key had no space in it: on M6 (22 Dec) "NSM · เสี่ยว" (1 note) showed the Library's 35,804 documents for an hour.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { setTenant } from '@ui-oracle/shared-ui';
import { getStats } from '../oracle';

// the test runner has no DOM: a small localStorage, as the browser has
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage ??= {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear(),
};
const realFetch = globalThis.fetch;
let asked = 0;
beforeEach(() => {
  asked = 0;
  globalThis.fetch = (async () => {
    asked++;
    // the answer follows whichever space is picked, as the server does
    const tenant = localStorage.getItem('arra-tenant') || 'default';
    return new Response(JSON.stringify({ total: tenant === 'library' ? 54545 : 1, by_type: {} }), { status: 200 });
  }) as unknown as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; setTenant(''); });

test('each space gets its own stats, not the first space it saw', async () => {
  setTenant('library');
  expect((await getStats()).total).toBe(54545);
  setTenant('nsm-xiaoer');
  expect((await getStats()).total).toBe(1);
  expect(asked).toBe(2);
  setTenant('library');
  expect((await getStats()).total).toBe(54545); // still cached for its own space
  expect(asked).toBe(2);
});
