/**
 * `rawBody: true` on an `apiRoutes[]` entry (#3140 B3, #3146): the route gets the request's bytes untouched.
 *
 * Without it Elysia reads the body before the handler runs and parses what it knows (JSON, `text/plain`, forms), so the bytes a
 * plugin sees are a parsed value or nothing: a snapshot sent as `text/plain` was refused, and an `application/x-ndjson`
 * import body arrived empty. With it the route is mounted with `parse: 'none'` (nothing reads the body first), core reads the
 * bytes from a clone, hands them over as `ctx.rawBody`, and leaves `ctx.request` unread, so a plugin may stream it instead.
 * `ctx.body` is `undefined` for such a route.
 *
 * Kept: the token guard still runs first (runtime-routes.ts `guarded`), and so does the body limit (middleware/body-limit.ts
 * answers 413 before the route is reached, by Content-Length or by counting); the read here counts again, because a limit that
 * only the first check knows is one a refactor can lose. The cost is one extra copy of the body in memory while the handler runs.
 */
import { maxBodyKbFromEnv } from '../middleware/body-limit.ts';

/** The body's bytes, or the 413 answer when it is over `ARRA_MAX_BODY_KB`. */
export async function readRawBody(request: Request): Promise<Uint8Array | Response> {
  const limitKb = maxBodyKbFromEnv();
  const maxBytes = limitKb * 1024;
  const tooLarge = () => Response.json({ error: 'Payload Too Large', message: `Request body exceeds ${limitKb}KB limit.`, statusCode: 413, limitKb }, { status: 413 });
  const declared = Number(request.headers.get('content-length'));
  if (Number.isSafeInteger(declared) && declared > maxBytes) return tooLarge();
  const body = request.clone().body;
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    total += chunk.value.byteLength;
    if (total > maxBytes) { await reader.cancel(); return tooLarge(); }
    chunks.push(chunk.value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
  return bytes;
}
