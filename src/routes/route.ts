// One file, one route. A route file says what it serves in its first line of code, in the same words the route
// table uses, and builds exactly that route:
//
//   export default route('PATCH /api/thread/:id/status', (app, path) => app.patch(path, handler, hook));
//
// scripts/gen-routes.ts reads the spec strings and writes each folder's routes.gen.ts (the list the server
// mounts) and its table; nothing lists routes by hand. route() checks at load time that the app it got back
// serves the spec and nothing else, so the spec cannot drift from the code.
import { Elysia } from 'elysia';

export const ROUTE_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export type RouteMethod = (typeof ROUTE_METHODS)[number];
export type RouteSpec<P extends string = string> = `${RouteMethod} ${P}`;

/** The spec a route file declared, kept on the app it returned. */
export const ROUTE_SPEC = Symbol.for('arra.route.spec');

export function parseRouteSpec(spec: string): { method: RouteMethod; path: string } {
  const match = /^(GET|POST|PUT|PATCH|DELETE) (\/\S*)$/.exec(spec);
  if (!match) throw new Error(`route spec must be "METHOD /path", got "${spec}"`);
  return { method: match[1] as RouteMethod, path: match[2] };
}

export function route<const P extends `/${string}`, R extends { routes: { method: string; path: string }[] }>(
  spec: RouteSpec<P>,
  build: (app: Elysia, path: P) => R,
): R {
  const { method, path } = parseRouteSpec(spec);
  const app = build(new Elysia(), path as P);
  const served = app.routes.map((r) => `${r.method} ${r.path}`);
  if (served.length !== 1 || served[0] !== `${method} ${path}`) {
    throw new Error(`route "${spec}" built ${served.length ? served.join(', ') : 'no route'}: one file, one route`);
  }
  return Object.assign(app, { [ROUTE_SPEC]: spec });
}
