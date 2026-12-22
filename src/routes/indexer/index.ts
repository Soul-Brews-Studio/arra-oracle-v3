// The indexer routes behind the store-admin gate (#3383). The routes are one file each and routes.gen.ts lists them; this file lists none.
// Gated: POST start and stop (they run or stop the index of the shared store), and POST reindex / scan when the body names a path of the
// caller's choosing (repoRoot pulls <path>/ψ/**.md from anywhere on the host into the space; sourcePath lists the files under any path).
// reindex and scan without a path stay in the caller's own space and stay open. What an open reindex covers is the route's own rule
// (#3388, reindex.ts): a named space that is not an admin indexes its own projects only; so does vaults/ingest for its picks.
import { Elysia } from 'elysia';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import routes from './routes.gen.ts';

const ALWAYS = /^\/api\/indexer\/(start|stop)\/?$/;
const WITH_PATH = /^\/api\/indexer\/(reindex|scan)\/?$/;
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
