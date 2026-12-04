/**
 * One file, one route, and no hand-written route lists (src/routes/route.ts, scripts/gen-routes.ts).
 *
 * Each route file declares `export default route('METHOD /path', ...)`; each folder's routes.gen.ts is
 * generated from those lines. This fails when a routes.gen.ts is stale (a route added, renamed or deleted
 * without regenerating), when a file declares two routes, or when two files declare the same route.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { generate } from '../../scripts/gen-routes.ts';
import { route } from '../../src/routes/route.ts';

describe('generated route lists', () => {
  const { outputs, problems, routes } = generate();

  test('every route file follows the rule', () => {
    expect(problems).toEqual([]);
    expect(routes.length).toBeGreaterThan(0);
  });

  test('every routes.gen.ts is up to date (run: bun scripts/gen-routes.ts)', () => {
    const stale = [...outputs].filter(([file, text]) => !existsSync(file) || readFileSync(file, 'utf-8') !== text);
    expect(stale.map(([file]) => file)).toEqual([]);
  });

  test('route() refuses an app that serves something other than its spec', () => {
    expect(() => route('GET /api/x', (app) => app.get('/api/y', () => 1))).toThrow('one file, one route');
    expect(() => route('GET /api/x', (app, path) => app.get(path, () => 1).post(path, () => 2))).toThrow('one file, one route');
    expect(() => route('GET api/x' as never, (app) => app)).toThrow('METHOD /path');
  });
});
