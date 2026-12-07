// One file, one route. A route file says what it serves in its first line of code, in the same words the route
// table uses, and builds exactly that route:
//
//   export default route('PATCH /api/thread/:id/status', (app, path) => app.patch(path, handler, hook));
//
// A route that takes options (stand-ins for tests, server state) gets them as a third argument with a default;
// the default export is built with the default, and .with(options) builds it again with others:
//
//   export default route('GET /api/health', (app, path, options: HealthOptions = {}) => app.get(path, ...));
//   healthRoute.with({ isDraining: () => true })
//
// The default route is built when the file loads, so a class or const its build function uses must be declared
// above the export (functions are hoisted, classes are not; tests/build/bundle-starts.test.ts catches it).
//
// scripts/gen-routes.ts reads the spec strings and writes each folder's routes.gen.ts (the list the server
// mounts) and its table; nothing lists routes by hand. route() checks that the app it got back serves the spec
// and nothing else, so the spec cannot drift from the code.
import { Elysia } from 'elysia';

export const ROUTE_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'ALL', 'WS'] as const;
export type RouteMethod = (typeof ROUTE_METHODS)[number];
export type RouteSpec<P extends string = string> = `${RouteMethod} ${P}`;

/** The spec a route file declared, kept on the app it returned. */
export const ROUTE_SPEC = Symbol.for('arra.route.spec');

type Served = { routes: { method: string; path: string }[] };
export type Route<R, D> = R & { [ROUTE_SPEC]: string; with(options: D): R };

/** The options a route (or a folder of routes) takes; {} when it takes none. */
export type RouteOptions<T> = T extends { with(options: infer D): unknown } ? NonNullable<D> : never;

export function parseRouteSpec(spec: string): { method: RouteMethod; path: string } {
  const match = /^(GET|POST|PUT|PATCH|DELETE|ALL|WS) (\/\S*)$/.exec(spec);
  if (!match) throw new Error(`route spec must be "METHOD /path", got "${spec}"`);
  return { method: match[1] as RouteMethod, path: match[2] };
}

export function route<const P extends `/${string}`, R extends Served, D = {}>(
  spec: RouteSpec<P>,
  build: (app: Elysia, path: P, options: D) => R,
): Route<R, D> {
  const { method, path } = parseRouteSpec(spec);
  const make = (options?: D): R => {
    const app = build(new Elysia(), path as P, options as D);
    const served = app.routes.map((r) => `${r.method} ${r.path}`);
    if (served.length !== 1 || served[0] !== `${method} ${path}`) {
      throw new Error(`route "${spec}" built ${served.length ? served.join(', ') : 'no route'}: one file, one route`);
    }
    return app;
  };
  return Object.assign(make(), { [ROUTE_SPEC]: spec, with: (options: D) => make(options) });
}
