import { API_BASE } from '../../api/oracle';
import type { ConnectToken } from '../../api/connect';

/** The server's /mcp as the page reaches it: the page's own origin (a Studio opened against another host, ?host=, uses that host). */
export function mcpUrl(mcpPath = '/mcp', origin = typeof window === 'undefined' ? '' : window.location.origin, apiBase = API_BASE): string {
  let base = origin;
  try { base = new URL(apiBase, origin || undefined).origin; } catch { /* a relative base: the page's origin */ }
  return `${base}${mcpPath}`;
}

export interface Snippet { key: 'claude' | 'codex' | 'cursor' | 'desktop'; text: string }

/** The four ready-to-paste setups for one token. The token appears in each, so they are shown only while the token is. */
export function snippets(url: string, token: string): Snippet[] {
  return [
    { key: 'claude', text: `claude mcp add --transport http arra ${url} --header "Authorization: Bearer ${token}"` },
    { key: 'codex', text: `[mcp_servers.arra]\nurl = "${url}"\nhttp_headers = { "Authorization" = "Bearer ${token}" }` },
    { key: 'cursor', text: JSON.stringify({ mcpServers: { arra: { url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2) },
    { key: 'desktop', text: JSON.stringify({ mcpServers: { arra: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', `Authorization: Bearer ${token}`] } } }, null, 2) },
  ];
}

/** The invite code of /connect?invite=<code>, or ''. */
export function inviteFromSearch(search: string): string {
  return new URLSearchParams(search).get('invite')?.trim() ?? '';
}

/** An invite link as the admin hands it on: the page's origin + the server's relative url. */
export function inviteLink(url: string, origin = typeof window === 'undefined' ? '' : window.location.origin): string {
  return `${origin}${url}`;
}

/** Times are GMT+7, labelled (Nat 2026-12-21). */
export function gmt7(ms: number | null | undefined): string {
  if (!ms) return '—';
  return `${new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ')} GMT+7`;
}

export const liveTokens = (tokens: ConnectToken[]) => tokens.filter((token) => !token.revoked);

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
