// A Studio page must not live under a prefix the SPA middleware leaves to the server.
// /mcp and /metrics were menu pages for a day: clicking them worked (client routing), but a
// reload or a pasted link got the server's JSON ("Missing Authorization header", 404).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pages from '../../../src/menu/frontend.ts';
import { isReservedPath } from '../../../src/middleware/spa.ts';

const appTsx = readFileSync(join(import.meta.dir, '../../../frontend/src/App.tsx'), 'utf8');
const routePaths = [...appTsx.matchAll(/<Route\s+path="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((p) => p !== '*')
  .map((p) => `/${p.replace(/^\//, '')}`);

describe('Studio page paths vs server-reserved prefixes', () => {
  test('App.tsx declares routes (the regex still matches)', () => {
    expect(routePaths.length).toBeGreaterThan(20);
  });

  test('no menu page path is reserved for the server', () => {
    expect(pages.map((p) => p.path).filter((p) => isReservedPath(p))).toEqual([]);
  });

  test('no App.tsx route is reserved for the server', () => {
    expect(routePaths.filter((p) => isReservedPath(p.replace(/\/:.*$/, '')))).toEqual([]);
  });
});
