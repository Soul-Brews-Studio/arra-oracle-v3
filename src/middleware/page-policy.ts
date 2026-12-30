/**
 * The Content-Security-Policy of Studio's page: where script may come from. Studio's own origin (the build, and the plugin
 * pages under /api/plugins/), the two inline scripts of index.html by their hash, and the origins this server's owner lists in
 * ARRA_PLUGIN_SCRIPT_ORIGINS (default none). Data is not limited: whom Studio reads from is the person's choice (shared-ui host.ts).
 * The hosted Studio (deploy/studio/worker.ts) sends the same policy with LOCAL_SCRIPT: its plugin pages come from this computer.
 */
import { createHash } from 'node:crypto';

const ORIGIN = /^https?:\/\/[a-z\d.-]+(?::\d+)?$/; // no wildcard, nothing that could end the directive; a policy has no form for [::1]
export const LOCAL_SCRIPT = ['http://localhost:*', 'http://127.0.0.1:*'];

/** The listed origins; an entry that is not a plain http(s) address is dropped. */
export function pluginScriptOrigins(raw: string | undefined = process.env.ARRA_PLUGIN_SCRIPT_ORIGINS): string[] {
  const origins = (raw ?? '').split(',').map((entry) => {
    try { return /^https?:/i.test(entry.trim()) ? new URL(entry).origin : ''; } catch { return ''; }
  });
  return [...new Set(origins)].filter((origin) => ORIGIN.test(origin));
}

/** `wasm-unsafe-eval` allows compiling WebAssembly (the brain and office pages), not eval of text. */
export function pagePolicy(html: string, origins: readonly string[] = []): string {
  const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(([, code]) => `'sha256-${createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  return [`script-src 'self' 'wasm-unsafe-eval' ${[...inline, ...origins].join(' ')}`.trim(), "object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'"].join('; ');
}

/** The page tells its own code the same list (shared-ui mayRunScriptFrom), so a refused page says why instead of only failing. */
export const withScriptOrigins = (html: string, origins: readonly string[]): string =>
  origins.length ? html.replace(/<head[^>]*>/i, (head) => `${head}<meta name="arra-script-origins" content="${origins.join(' ')}">`) : html;
