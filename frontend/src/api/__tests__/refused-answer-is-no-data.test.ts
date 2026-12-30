/**
 * What a server says instead of the data is never the data: every read here throws the reason, and the next good answer is not hidden by a
 * kept bad one. A page once drew `{ error }` as its numbers and took all of Studio down.
 */
import { afterEach, expect, test } from 'bun:test';
import * as api from '../oracle';

const READS: Record<string, () => Promise<unknown>> = {
  search: () => api.search('tea'), list: () => api.list('all', 5), getStats: api.getStats, reflect: api.reflect, getDoc: () => api.getDoc('made-up'),
  getDashboardSummary: api.getDashboardSummary, getDashboardActivity: api.getDashboardActivity, getDashboardGrowth: api.getDashboardGrowth,
  getFeed: api.getFeed, getPlugins: api.getPlugins, loadPlugin: () => api.loadPlugin('made-up'), getAuthStatus: api.getAuthStatus, getSettings: api.getSettings,
};
/** Not reads of JSON, or they hand the reason back in `error` themselves (file-says-why.test.ts). */
const OTHERS = ['FeedNotInstalledError', 'apiUrl', 'getFile', 'liveSocket', 'login', 'logout', 'ping', 'stripProjectPrefix', 'updateSettings'];

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
/** The message itself: for a program that cannot be compiled, bun's `rejects.toThrow('400')` is true whatever the message says. */
const reason = (read: () => Promise<unknown>) => read().then(() => 'no error', (error: Error) => error.message);
const answer = (make: () => Response) => { globalThis.fetch = (async () => make()) as unknown as typeof fetch; };

test('every function of the file is in one of the two lists', () => {
  const functions = Object.entries(api).filter(([, value]) => typeof value === 'function').map(([name]) => name);
  expect(functions.sort()).toEqual([...Object.keys(READS), ...OTHERS].sort());
});

for (const [name, read] of Object.entries(READS)) {
  test(`${name}: refused, failing or behind a broken proxy, it throws; then the good answer comes through`, async () => {
    answer(() => Response.json({ success: false, error: 'made-up reason' }, { status: 400 }));
    expect(await reason(read)).toContain(name === 'loadPlugin' ? '/api/plugins/made-up returned 400' : 'made-up reason');
    answer(() => Response.json({ message: 'no error key here' }, { status: 503 }));
    expect(await reason(read)).toContain('503');
    answer(() => new Response('<h1>Bad Gateway</h1>', { status: 502, headers: { 'content-type': 'text/html' } }));
    expect(await reason(read)).toContain('502');
    if (name === 'loadPlugin') return; // its good answer is a program
    answer(() => Response.json({ total: 7, results: [] }));
    expect(await read()).toMatchObject({ total: 7 });
  });
}
