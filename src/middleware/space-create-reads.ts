/**
 * POST routes the space-create gate (src/middleware/space-create.ts, #3388) lets on under a space this server does not
 * know, because they store nothing under that space. The list is exact paths (after the /api/v1 rewrite), never a
 * prefix, and where the body decides between a read and a write the body is read here and must say "read":
 *
 *   - POST /api/auth/login, /api/auth/logout, /api/auth/passkey/login/options and .../verify: a session cookie; nothing
 *     is stored under the space. A browser holding a stale space id
 *     must still be able to sign out.
 *   - POST /api/verify: a report unless `check` is false (that one repairs rows).
 *   - POST /api/tiers/resolve: a dry run unless `dry_run` is false.
 *   - POST /api/connect/token with an invite code: the invite names its own space, the header's space is not used.
 *     Without a code the token is minted for the header's space, so that stays refused.
 *
 * Fails closed: a body that is not JSON, not an object, over 64 KB, or sent with another content type is "a write".
 * A plugin's own POST route is never on this list (the plugin decides by its body what it does).
 */
const MAX_BODY_BYTES = 64 * 1024;
type Body = Record<string, unknown>;

const unsetOrTrue = (value: unknown): boolean => value === undefined || value === true;
const READS: Record<string, ((body: Body) => boolean) | true> = {
  '/api/auth/login': true,
  '/api/auth/logout': true,
  '/api/auth/passkey/login/options': true, // a challenge in memory and a cookie: nothing under the space
  '/api/auth/passkey/login/verify': true,
  '/api/verify': (body) => unsetOrTrue(body.check),
  '/api/tiers/resolve': (body) => unsetOrTrue(body.dry_run),
  '/api/connect/token': (body) => typeof body.invite === 'string' && body.invite.trim() !== '',
};

/** The body as text, read from a copy so the route still gets it. Null when it is larger than the cap. */
async function smallBody(request: Request): Promise<string | null> {
  if (!request.body) return '';
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return null;
  const reader = request.clone().body!.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** The JSON object of the body; an empty body is `{}`; anything else is null. */
async function jsonObject(request: Request): Promise<Body | null> {
  const text = await smallBody(request);
  if (text === null) return null;
  if (!text.trim()) return {};
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type')?.trim() ?? '')) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Body : null;
  } catch { return null; }
}

/** True when this POST only reads, so an unknown space answers it as before. Any doubt is false. */
export async function postOnlyReads(request: Request): Promise<boolean> {
  if (request.method.toUpperCase() !== 'POST') return false;
  let rule: ((body: Body) => boolean) | true | undefined;
  try {
    const pathname = new URL(request.url).pathname;
    rule = Object.hasOwn(READS, pathname) ? READS[pathname] : undefined;
  } catch { return false; }
  if (!rule) return false;
  if (rule === true) return true;
  try {
    const body = await jsonObject(request);
    return body !== null && rule(body);
  } catch { return false; }
}
