// A Studio page must not live under a prefix the SPA middleware leaves to the server.
// /mcp and /metrics were menu pages for a day: clicking them worked (client routing), but a
// reload or a pasted link got the server's JSON ("Missing Authorization header", 404).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pages from '@/menu/frontend.ts';
import { isReservedPath } from '@/middleware/spa.ts';

const appTsx = readFileSync(join(import.meta.dir, '../../../frontend/src/App.tsx'), 'utf8');
// Plugin pages are declared in their own list since 2026-12-07 (everything is a plugin), not as <Route> lines.
const pluginPages = readFileSync(join(import.meta.dir, '../../../frontend/src/plugins/pages.tsx'), 'utf8');
const pluginPaths = [...pluginPages.matchAll(/\{ plugin: '[^']+', path: '([^']+)'/g)].map((m) => m[1]);
const routePaths = [...[...appTsx.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]), ...pluginPaths]
  .filter((p) => p !== '*')
  .map((p) => `/${p.replace(/^\//, '')}`);

describe('Studio page paths vs server-reserved prefixes', () => {
  test('App.tsx declares routes (the regex still matches)', () => {
    expect(routePaths.length).toBeGreaterThan(20);
  });

  test('the plugin page list is read too (its regex still matches)', () => {
    // Movers keep removing entries, so no count or name is pinned: the regex must find EVERY entry the file declares
    // (a format change that it stops matching would leave pluginPaths short of the entries), and the stable ones are there.
    const declared = (pluginPages.match(/\{ plugin: '/g) ?? []).length;
    expect(declared).toBeGreaterThan(0);
    expect(pluginPaths).toHaveLength(declared);
    expect(pluginPaths).toContain('pulse');
    expect(pluginPaths).not.toContain('hub'); // the Hub page is the plugin arra-hub's now
  });

  test('no menu page path is reserved for the server', () => {
    expect(pages.map((p) => p.path).filter((p) => isReservedPath(p))).toEqual([]);
  });

  test('no App.tsx route is reserved for the server', () => {
    expect(routePaths.filter((p) => isReservedPath(p.replace(/\/:.*$/, '')))).toEqual([]);
  });
});
