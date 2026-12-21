// The indexer routes behind the store-admin gate (#3383). The routes are one file each and routes.gen.ts lists them; this file lists none.
// Gated: POST start and stop (they run or stop the index of the shared store), and POST reindex / scan when the body names a path of the
// caller's choosing (repoRoot pulls <path>/ψ/**.md from anywhere on the host into the space; sourcePath lists the files under any path).
// reindex and scan without a path stay in the caller's own space and stay open.
import { Elysia } from 'elysia';
import { storeAdminDenied } from '@/server/store-admin.ts';
import routes from './routes.gen.ts';

const ALWAYS = /^\/api\/indexer\/(start|stop)\/?$/;
const WITH_PATH = /^\/api\/indexer\/(reindex|scan)\/?$/;
const PATH_FIELDS = ['repoRoot', 'sourcePath'] as const;

/** True when a request body names a host path. A body that is not JSON counts when it mentions a path field at all (fail closed). */
export function bodyNamesPath(text: string): boolean {
  if (!text.trim()) return false;
  try {
    const body = JSON.parse(text);
    if (body === null || typeof body !== 'object') return false;
    return PATH_FIELDS.some((field) => Boolean((body as Record<string, unknown>)[field]));
  } catch {
    return PATH_FIELDS.some((field) => text.includes(field));
  }
}

export async function needsIndexerAdmin(request: Request): Promise<boolean> {
  if (request.method.toUpperCase() !== 'POST') return false;
  const { pathname } = new URL(request.url);
  if (ALWAYS.test(pathname)) return true;
  if (!WITH_PATH.test(pathname)) return false;
  return bodyNamesPath(await request.clone().text().catch(() => ''));
}

export function createIndexerApi(env?: Record<string, string | undefined>, inner: Elysia<any, any, any, any, any, any, any> = routes as never) {
  return new Elysia({ name: 'indexer-store-admin' })
    // onRequest, not onBeforeHandle: body validation runs before beforeHandle and would answer 422 with the schema to a caller who is not an admin.
    .onRequest(async ({ request, set }) => {
      if (!(await needsIndexerAdmin(request))) return;
      const denied = storeAdminDenied(request, env ?? process.env);
      if (!denied) return;
      set.status = denied.status;
      return { error: denied.error };
    })
    .use(inner as never);
}

export default createIndexerApi();
