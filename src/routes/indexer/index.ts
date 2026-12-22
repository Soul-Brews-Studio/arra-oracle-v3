// The indexer routes behind the store-admin gate (#3383). The routes are one file each and routes.gen.ts lists them; this file lists none.
// Gated: POST start and stop (they run or stop the index of the shared store), POST scan (it lists the files under the server's root), and
// POST reindex when the body names a path of the caller's choosing (repoRoot pulls <path>/ψ/**.md from anywhere on the host). Who may start a reindex without a path is the route's own rule
// (reindex.ts, src/server/index-run-rule.ts): an admin, or a named space with its own token for its own projects; so for vaults/ingest.
import { Elysia } from 'elysia';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import routes from './routes.gen.ts';

const ALWAYS = /^\/api\/indexer\/(start|stop|scan)\/?$/;
const WITH_PATH = /^\/api\/indexer\/reindex\/?$/;
const PATH_FIELDS = ['repoRoot', 'sourcePath'] as const;

const isPathField = (key: string) => PATH_FIELDS.some((field) => field.toLowerCase() === key.toLowerCase());

function jsonNamesPath(text: string): boolean {
  try {
    const body = JSON.parse(text);
    if (body === null || typeof body !== 'object') return false;
    return Object.entries(body as Record<string, unknown>).some(([key, value]) => isPathField(key) && Boolean(value));
  } catch {
    return true; // says it is JSON and is not: Elysia may still read it another way, so fail closed
  }
}

/**
 * True when a request body names a host path. It reads the body the way Elysia will, so a percent-encoded key (repo%52oot) in a form
 * body is seen as repoRoot. Keys match ignoring case. Any other content type with a body counts as naming a path (fail closed).
 */
export async function bodyNamesPath(request: Request): Promise<boolean> {
  const text = await request.clone().text().catch(() => null);
  if (text === null) return true;
  if (!text.trim()) return false;
  const type = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (type === 'application/json') return jsonNamesPath(text);
  if (type === 'application/x-www-form-urlencoded') return [...new URLSearchParams(text).keys()].some(isPathField);
  if (type === 'multipart/form-data') {
    try { return [...(await request.clone().formData()).keys()].some(isPathField); } catch { return true; }
  }
  return true;
}

export async function needsIndexerAdmin(request: Request): Promise<boolean> {
  if (request.method.toUpperCase() !== 'POST') return false;
  const { pathname } = new URL(request.url);
  if (ALWAYS.test(pathname)) return true;
  if (!WITH_PATH.test(pathname)) return false;
  return bodyNamesPath(request);
}

export function createIndexerApi(env?: Record<string, string | undefined>, inner: Elysia<any, any, any, any, any, any, any> = routes as never) {
  return new Elysia({ name: 'indexer-store-admin' })
    // onRequest, not onBeforeHandle: body validation runs before beforeHandle and would answer 422 with the schema to a caller who is not an admin.
    .onRequest(async ({ request, set }) => {
      if (!(await needsIndexerAdmin(request))) return;
      const denied = storeAdminDenied(request, env ?? process.env);
      if (denied) return denyStoreAdmin(request, set, denied);
    })
    .use(inner as never);
}

export default createIndexerApi();
