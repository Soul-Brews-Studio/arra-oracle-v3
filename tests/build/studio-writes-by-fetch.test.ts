// A write by a login counts only with the mark that Studio's own `window.fetch` adds (src/server/login-writes.ts), so Studio asks for a write in no other way:
// no XMLHttpRequest, no beacon, no form that posts by itself, no fetch taken out of `window` before the mark was put in.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '../..');
const files = ['frontend/src', 'frontend/shared-ui/src'].flatMap((dir) => [...new Bun.Glob('**/*.{ts,tsx}').scanSync(join(ROOT, dir))].map((file) => `${dir}/${file}`)).filter((file) => !file.includes('__tests__'));
const OTHER_WAYS = /\bXMLHttpRequest\b|\bsendBeacon\b|<form[^>]*method=["{']+post|\.submit\(\)|\bfetch\.bind\(/i;
/** These two wrap window.fetch: space.ts adds the mark, ui-error-bus.ts notes a failed request and hands it on. */
const WRAPPERS = ['frontend/shared-ui/src/space.ts', 'frontend/src/lib/ui-error-bus.ts'];

test('every request of Studio goes through window.fetch', () => {
  expect(files.length).toBeGreaterThan(200);
  expect(files.filter((file) => OTHER_WAYS.test(readFileSync(join(ROOT, file), 'utf8'))).sort()).toEqual(WRAPPERS);
});
