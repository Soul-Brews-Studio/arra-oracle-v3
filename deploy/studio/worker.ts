/**
 * studio.buildwithoracle.com: the hosted Studio (Cloudflare Worker `oracle-studio`, custom domain bound in the
 * dashboard). Serves this repo's frontend/dist as a thin client; the backend is the user's own arra on localhost.
 * Moved here from ui-oracle/apps/studio on 2026-12-09 (the Studio itself moved in a664eba0). Deploy:
 *   cd frontend && bun run build && cd .. && bunx wrangler deploy --config deploy/studio/wrangler.json
 */
import { LOCAL_SCRIPT, pagePolicy } from '../../src/middleware/page-policy';

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

const HELP = {
  error: "API not available on deployed studio",
  message:
    "studio.buildwithoracle.com is a thin client: the API runs on your own machine. " +
    "Start it with `bunx --bun github:Soul-Brews-Studio/arra-oracle-v3#alpha`, then press Change host " +
    "if it is not on localhost:47778.",
  docs: "https://github.com/Soul-Brews-Studio/arra-oracle-v3",
};

// Hashed by Vite — safe to cache forever. Covers /assets/* and any *-[hash].{js,css,png,woff2,...}
const HASHED_ASSET = /\/(?:assets\/|[^/]+-)[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/i;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Forum moved to forum.buildwithoracle.com — 302 during bake, bump to 301 after 48h.
    if (url.pathname === '/forum' || url.pathname.startsWith('/forum/') || url.pathname.startsWith('/forum?')) {
      return Response.redirect(
        `https://forum.buildwithoracle.com/${url.search}`,
        302,
      );
    }

    if (url.pathname.startsWith("/api/") || url.pathname === "/api") {
      return Response.json(HELP, {
        status: 404,
        headers: { "cache-control": "no-store" },
      });
    }

    const response = await env.ASSETS.fetch(request);
    if (!response.ok) return response;

    const headers = new Headers(response.headers);

    if (HASHED_ASSET.test(url.pathname)) {
      // Content-addressed: immutable forever.
      headers.set("cache-control", "public, max-age=31536000, immutable");
    } else {
      // Unhashed — short TTL + SWR so next deploy propagates within 1h
      // but reloads within 24h serve instantly from cache.
      headers.set("cache-control", "public, max-age=3600, stale-while-revalidate=86400");
    }

    // Studio's page: script from this deployment and from the arra on the visitor's own computer, nowhere else.
    if (headers.get("content-type")?.startsWith("text/html") && request.method === "GET") {
      const html = await response.text();
      headers.set("content-security-policy", pagePolicy(html, LOCAL_SCRIPT));
      // Asked for again each time, whole.
      headers.set("cache-control", "no-cache");
      headers.delete("etag");
      return new Response(html, { status: response.status, statusText: response.statusText, headers });
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
