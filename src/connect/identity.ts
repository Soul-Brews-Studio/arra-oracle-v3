/**
 * Who is asking, for "Connect my AI" (src/routes/connect/). The server listens on 127.0.0.1 and is reached through
 * `tailscale serve`, which adds Tailscale-User-Login / Tailscale-User-Name for a tailnet user and overwrites any value the client sent.
 * So the headers are trusted ONLY when the socket peer (stamped by the server into x-arra-peer-ip, never client-settable) is loopback,
 * and never when ARRA_TRUST_TAILSCALE_IDENTITY=0. No header = anonymous. A loopback peer can also be a web page in the owner's browser,
 * so the Host must be one the relay or this machine carries (trusted-host.ts): loopback, *.ts.net, a tailnet address, ARRA_TRUSTED_HOSTS.
 */
import { isLoopback } from '../arra/net.ts';
import { crossOriginRefusal } from './cross-site.ts';
import { isIdentityHostTrusted } from './trusted-host.ts';
import { configuredMcpHttpToken } from '../mcp/http-auth.ts';
import { TENANT_API_KEY_HEADER } from '../middleware/tenant.ts';
import { isOneSpacesCredential } from '../middleware/space-credential.ts';
import { timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;
export const LOGIN_HEADER = 'tailscale-user-login';
export const NAME_HEADER = 'tailscale-user-name';
export interface Identity { login: string; name: string; source: 'tailscale' | 'invite' }

/** Cloudflare's tunnel is a loopback proxy too, and it passes client headers through: such a request never carries a Tailscale identity. */
const FOREIGN_PROXY_HEADERS = ['cf-connecting-ip', 'cf-ray'];

/** A header value without control characters, at most `max` long. */
export function cleanText(value: string | null | undefined, max = 200): string {
  return (value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

/** Tailscale Q-encodes a non-ASCII name as `=?utf-8?q?...?=` (RFC 2047); anything else is returned as it came. */
export function decodeHeaderName(value: string): string {
  const match = /^=\?utf-8\?q\?(.*)\?=$/i.exec(value.trim());
  if (!match) return value;
  const bytes = match[1].replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  try { return new TextDecoder().decode(Uint8Array.from(bytes, (ch) => ch.charCodeAt(0))); } catch { return value; }
}

export function tailscaleIdentity(headers: Headers, env: Env = process.env): Identity | null {
  if (env.ARRA_TRUST_TAILSCALE_IDENTITY?.trim() === '0') return null;
  if (!isLoopback(headers.get('x-arra-peer-ip')?.trim())) return null;
  if (FOREIGN_PROXY_HEADERS.some((name) => headers.has(name))) return null;
  if (!isIdentityHostTrusted(headers, env)) return null;
  const login = cleanText(headers.get(LOGIN_HEADER));
  if (!login) return null;
  return { login, name: cleanText(decodeHeaderName(headers.get(NAME_HEADER) ?? '')) || login, source: 'tailscale' };
}

/** The login rides on every request of that browser, so it counts only when no page of another site made the request, reads included. */
export function identityOf(request: Request, env: Env = process.env): Identity | null {
  return crossOriginRefusal(request) ? null : tailscaleIdentity(request.headers, env);
}

export function bearerOf(headers: Headers): string {
  return headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? '';
}

function isMaster(headers: Headers, env: Env): boolean {
  const given = bearerOf(headers);
  const master = configuredMcpHttpToken(env);
  if (!given || !master) return false;
  const a = Buffer.from(given), b = Buffer.from(master);
  return a.length === b.length && timingSafeEqual(a, b) && !isOneSpacesCredential(given, env);
}

export function adminLogins(env: Env = process.env): string[] {
  return (env.ARRA_ADMIN_LOGINS ?? '').split(',').map((login) => login.trim().toLowerCase()).filter(Boolean);
}

/** Admin = the holder of the master MCP token (Bearer), or a Tailscale login listed in ARRA_ADMIN_LOGINS. */
export function isAdminRequest(request: Request, env: Env = process.env): boolean {
  if (isMaster(request.headers, env)) return true;
  const given = bearerOf(request.headers), key = request.headers.get(TENANT_API_KEY_HEADER)?.trim() ?? '';
  if ((given && isOneSpacesCredential(given, env)) || (key && isOneSpacesCredential(key, env))) return false; // it speaks for one space, and the login beside it does not lift it
  const who = identityOf(request, env);
  return !!who && adminLogins(env).includes(who.login.toLowerCase());
}
