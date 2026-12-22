// GET /api/map3d: the DB/FTS-backed globe, built and cached off the server thread (src/db/cached-inventory.ts) and
// sent as the JSON text it already is, so 25 MB is not parsed and serialized again on every request. One tenant: with
// no tenant the rows had no index to walk (a sort of all 530k documents); `default` walks idx_documents_tenant_indexed.
//
// Sent once per build (Nat 2026-12-08: "api call is slow, can we have a cache"): the response middleware gzipped the
// 25 MB on the server thread for every request (150-300 ms each, everything else waiting). Now the gzip is made once
// per body, the response carries an ETag, and a client that already has this build gets 304 and no body. computed_at
// is when the body was built, not when it was asked for, so the same build is the same bytes.
import { documentInventory, map3dBody, map3dBuiltAt } from '@/db/cached-inventory.ts';
import { withTotal } from '@/db/map3d-body.ts';
import { onMap3dStale } from '@/db/map3d-stale.ts';
import { acceptedEncoding } from '@/middleware/compress.ts';
import { activeTenantId } from '@/middleware/tenant.ts';

type Sent = { body: string; total: number; json: string; etag: string; gzip?: Uint8Array };
const sent = new Map<string, Sent>();
onMap3dStale(() => sent.clear()); // the text of removed notes goes; the next request makes it again

const matches = (header: string | null, etag: string) =>
  !!header && header.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag);

export async function handleMap3d(_model?: string, request?: Request): Promise<Response> {
  const tenant = activeTenantId();
  const [body, inventory] = await Promise.all([map3dBody(tenant), documentInventory(tenant)]);
  const total = inventory.ftsIndexed ?? inventory.total;
  const key = tenant ?? '*';
  let s = sent.get(key);
  if (!s || s.body !== body || s.total !== total) {
    const json = withTotal(body, total, new Date(map3dBuiltAt(tenant) ?? Date.now()).toISOString());
    s = { body, total, json, etag: `"m3d-${Bun.hash(json).toString(36)}"` };
    sent.set(key, s);
  }
  // no-cache: the browser keeps the copy but asks each time, so a new build shows on the next visit
  const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', etag: s.etag, 'cache-control': 'no-cache', vary: 'Accept-Encoding' };
  if (matches(request?.headers.get('if-none-match') ?? null, s.etag)) return new Response(null, { status: 304, headers });
  if (acceptedEncoding(request?.headers.get('accept-encoding') ?? null) === 'gzip') {
    s.gzip ??= Bun.gzipSync(s.json);
    return new Response(s.gzip, { headers: { ...headers, 'content-encoding': 'gzip' } });
  }
  return new Response(s.json, { headers });
}
