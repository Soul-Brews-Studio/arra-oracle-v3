/**
 * Serve the built React app from `frontend/dist`.
 *
 * CLAUDE.md documented single-process production mode ("the backend serves both
 * API endpoints and the built React app from frontend/dist/") but nothing
 * implemented it: `/settings`, `/plugins`, `/status` all 404'd while
 * `frontend/dist/index.html` sat on disk. See #2831.
 *
 * Two constraints shaped this:
 *
 * 1. `/` must keep returning the JSON root endpoint for non-browser clients.
 *    `maw arra` and the enrichment added in #2820 read it. So the SPA is served
 *    by CONTENT NEGOTIATION: a request that accepts `text/html` gets the app,
 *    everything else keeps today's JSON byte-for-byte.
 *
 * 2. API surfaces must never be shadowed. Anything under an API prefix falls
 *    through untouched, so a missing endpoint still 404s as JSON rather than
 *    silently returning HTML — which would turn a routing bug into a confusing
 *    parse error at the caller.
 */
import { Elysia } from 'elysia';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';
import { pagePolicy, pluginScriptOrigins, withScriptOrigins } from './page-policy.ts';

/** Prefixes the SPA must never intercept. */
// /instructions is a plain-text agent guide (#3110): browsers get the text too, not the app shell.
const RESERVED_PREFIXES = ['/api', '/mcp', '/simple', '/health', '/metrics', '/plugins/', '/instructions'];

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

export function contentTypeFor(pathname: string): string {
  const dot = pathname.lastIndexOf('.');
  if (dot === -1) return 'application/octet-stream';
  return CONTENT_TYPES[pathname.slice(dot).toLowerCase()] ?? 'application/octet-stream';
}

export function isReservedPath(pathname: string): boolean {
  return RESERVED_PREFIXES.some((prefix) =>
    prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function wantsHtml(request: Request): boolean {
  const accept = request.headers.get('accept') ?? '';
  // `*/*` (curl, fetch defaults) must NOT count — otherwise every JSON client
  // gets HTML. Only an explicit text/html preference wins.
  return accept.split(',').some((part) => part.trim().toLowerCase().startsWith('text/html'));
}

/** Resolve a request path inside distDir, refusing anything that escapes it. */
export function safeAssetPath(distDir: string, pathname: string): string | null {
  const decoded = (() => {
    try {
      return decodeURIComponent(pathname);
    } catch {
      return null;
    }
  })();
  if (decoded == null || decoded.includes('\0')) return null;
  const root = resolve(distDir);
  const candidate = resolve(root, `.${normalize(decoded)}`);
  return candidate === root || candidate.startsWith(`${root}/`) ? candidate : null;
}

export function resolveDistDir(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.ORACLE_FRONTEND_DIST?.trim();
  if (explicit) return resolve(explicit);
  const repoRoot = env.ORACLE_REPO_ROOT?.trim() || process.cwd();
  return join(resolve(repoRoot), 'frontend', 'dist');
}

export type SpaOptions = { distDir?: string; env?: Record<string, string | undefined> };

/** A regular, non-empty file of the build (`/plugins/` files may be empty, as before), or null. */
function buildFile(distDir: string, pathname: string, allowEmpty: boolean): string | null {
  const asset = safeAssetPath(distDir, pathname);
  // A folder in the build (old Studio ships dist/plugins/) is a route, not a file:
  // Bun.file on a directory throws EISDIR, so only regular files are served here.
  // index.html is the shell, never a file, known by its place on the disk.
  if (!asset || !existsSync(asset) || !statSync(asset).isFile()) return null;
  const [file, index] = [statSync(asset), statSync(join(distDir, 'index.html'))];
  if (file.ino === index.ino && file.dev === index.dev) return null;
  return allowEmpty || Bun.file(asset).size > 0 ? asset : null;
}

/**
 * What this middleware answers for a request: a file of the build, the app shell, or null (the routes answer).
 * One function for the middleware and for src/middleware/default-tenant.ts, so "the SPA serves it" means the same in both.
 */
export function spaTarget(request: Request, distDir: string = resolveDistDir()): { file: string } | 'shell' | null {
  // A build may legitimately be absent (dev, CI, API-only deploys). Checked per
  // request rather than at construction so `bun run build` needs no restart.
  if (!existsSync(join(distDir, 'index.html'))) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const pathname = new URL(request.url).pathname;
  // /plugins/ stays reserved for routes, but a real file the build ships there is the build's: Studio's
  // canvas loads /plugins/cube.mjs etc. from dist, and the reservation turned every one into a JSON 404
  // ("Could not load cube", 2026-11-30). Only regular files in dist pass; anything else falls through.
  if (pathname.startsWith('/plugins/')) {
    const file = buildFile(distDir, pathname, true);
    if (file) return { file };
  }
  // /plugins/:name is a Studio page too (one plugin's details, 2026-12-07): a browser asking for HTML on a path
  // with no file extension gets the app shell; files and JSON clients keep the reservation.
  const pluginPage = /^\/plugins\/[^/.]+\/?$/.test(pathname) && wantsHtml(request);
  if (isReservedPath(pathname) && !pluginPage) return null;
  // Real build artefacts (/assets/*, favicon, …) are served regardless of Accept.
  const file = pathname === '/' ? null : buildFile(distDir, pathname, false);
  if (file) return { file };
  // Everything else: browsers get the app shell so deep links work; JSON clients fall through to the routes they asked for.
  // /hub (#3110) is a Studio route like any other: one app shell, one dist.
  return wantsHtml(request) ? 'shell' : null;
}

export function createSpaMiddleware(options: SpaOptions = {}) {
  const distDir = options.distDir ?? resolveDistDir(options.env);
  const indexPath = join(distDir, 'index.html');
  const listed = (options.env ?? process.env).ARRA_PLUGIN_SCRIPT_ORIGINS;
  const origins = pluginScriptOrigins(listed);
  const dropped = (listed ?? '').split(',').filter((entry) => entry.trim() && !pluginScriptOrigins(entry).length);
  if (dropped.length) console.warn(`[studio] ARRA_PLUGIN_SCRIPT_ORIGINS: not a plain http(s) origin, ignored: ${dropped.join(', ')}`);
  /** Every HTML answer carries the policy, whatever the file is called. */
  const page = (path: string) => {
    const html = readFileSync(path, 'utf8');
    return new Response(withScriptOrigins(html, origins), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'content-security-policy': pagePolicy(html, origins) },
    });
  };

  return new Elysia({ name: 'spa' }).onRequest(function spaOnRequest({ request }) {
    const target = spaTarget(request, distDir);
    if (!target) return;
    if (target === 'shell') return page(indexPath);
    const type = contentTypeFor(target.file);
    return type.startsWith('text/html') ? page(target.file) : new Response(Bun.file(target.file), { headers: { 'content-type': type } });
  });
}
