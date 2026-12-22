/**
 * Whose route is this? The loader puts an owner on every route app it builds; the mount (runtime-routes.ts) asks the owner
 * before it hands a request over. A route app without an owner is never served: nobody could switch it off.
 */
import type { Elysia } from 'elysia';

type RouteApp = Elysia<any, any, any, any, any, any, any>;

export interface RouteOwner {
  plugin: string;
  /** Is the plugin on at this moment? Asked for every request (plugin-on.ts). */
  isOn: () => boolean;
  /** The path as declared, for the log (call-log.ts): it holds `:id`, not an id. */
  path?: string;
  /** Only the owner of this server may call it (master-only.ts). */
  masterOnly: boolean;
  /** ... and an admin login too, since it only reads (LOGIN_READS there). */
  loginReads?: boolean;
}
/** The owner for this request: a mark can be on one method, and the one app of all plugin servers belongs to the plugin its path names. */
export type OwnerFor = (request: Request) => RouteOwner | undefined;

const owners = new WeakMap<object, OwnerFor>();

export function ownRoute(app: RouteApp, owner: OwnerFor): RouteApp {
  owners.set(app, owner);
  return app;
}

export const ownerOf = (app: RouteApp, request: Request): RouteOwner | undefined => owners.get(app)?.(request);

/** `:name` of /api/plugins/:name/server/..., decoded the way the router decodes it; null when it cannot be decoded. */
export function serverRoutePlugin(request: Request): string | null {
  const segment = new URL(request.url).pathname.replace(/^\/+/, '').split('/')[2] ?? '';
  try { return decodeURIComponent(segment); } catch { return null; }
}
