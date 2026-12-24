// A new GET route is asked about closed notes by the sweep over the whole server, or is named with the reason why it shows none.
// The other half, for the code behind the routes: readers-ask-what-is-open.test.ts.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BY_FILE, BY_ID, LISTS, OF_TRACE, SHOWS_NONE } from '@tests/_support/closed-notes-doors.ts';

const src = path.resolve(import.meta.dir, '../../src');
const routes = [...new Set([...new Bun.Glob('**/routes.gen.ts').scanSync(src)].flatMap((file) => [...readFileSync(path.join(src, file), 'utf-8').matchAll(/spec: 'GET ([^']+)'/g)].map((m) => m[1]!)))].sort();
const matches = (route: string, url: string) => new RegExp(`^${route.replace(/:\w+/g, '[^/]+')}$`).test(url.replace(/\?.*/, ''));
const asked = [...LISTS, ...BY_ID, ...BY_FILE, ...OF_TRACE], none = Object.values(SHOWS_NONE).flat();

test('every GET route is swept, or says why it shows no note', () => {
  expect(routes.length).toBeGreaterThan(90);
  expect(routes.filter((route) => !none.includes(route) && !asked.some((url) => matches(route, url)))).toEqual([]);
});
test('both lists name routes that are there, and no route is on both', () => {
  expect(asked.filter((url) => !routes.some((route) => matches(route, url)))).toEqual([]);
  expect(none.filter((route) => !routes.includes(route) || asked.some((url) => url.replace(/\?.*/, '') === route))).toEqual([]);
});
