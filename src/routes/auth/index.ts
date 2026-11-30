/**
 * Auth routes — /api/auth/{status,login,logout}
 *
 * Shared session helpers live here so the settings/ and feed/ groups
 * can import them for their auth guards without an extra file.
 */

import { Elysia } from 'elysia';
import { createHmac, timingSafeEqual } from 'crypto';
import { getScopedSetting } from '../../db/scoped-settings.ts';
import { activeTenantId, DEFAULT_TENANT_ID } from '../../middleware/tenant.ts';
import { peerIp } from '../../arra/net.ts';
import { statusRoute } from './status.ts';
import { loginRoute } from './login.ts';
import { logoutRoute } from './logout.ts';
import { passkeyRoutes } from './passkey.ts';

const SESSION_SECRET = process.env.ORACLE_SESSION_SECRET || crypto.randomUUID();
export const SESSION_COOKIE_NAME = 'oracle_session';
export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
type SessionPayload = { exp: number; tenant: string };

export function isLocalIp(ip: string): boolean {
  const value = ip.trim().toLowerCase();
  const normalized = value.startsWith('::ffff:') ? value.slice('::ffff:'.length) : value;
  return normalized === '127.0.0.1'
      || normalized === '::1'
      || normalized === 'localhost'
      || normalized.startsWith('192.168.')
      || normalized.startsWith('10.')
      || normalized.startsWith('172.16.')
      || normalized.startsWith('172.17.')
      || normalized.startsWith('172.18.')
      || normalized.startsWith('172.19.')
      || normalized.startsWith('172.20.')
      || normalized.startsWith('172.21.')
      || normalized.startsWith('172.22.')
      || normalized.startsWith('172.23.')
      || normalized.startsWith('172.24.')
      || normalized.startsWith('172.25.')
      || normalized.startsWith('172.26.')
      || normalized.startsWith('172.27.')
      || normalized.startsWith('172.28.')
      || normalized.startsWith('172.29.')
      || normalized.startsWith('172.30.')
      || normalized.startsWith('172.31.');
}

export function remoteAddress(server: any, request: Request): string {
  // The socket address startServer stamped (x-arra-peer-ip): requestIP() is null once the v1
  // rewrite has made a new Request, and the old fallback then called every client 127.0.0.1.
  let peer = peerIp(request) ?? '';
  if (!peer) {
    try {
      const info = server?.requestIP?.(request);
      if (info && typeof info.address === 'string') peer = info.address;
    } catch { /* ignore */ }
  }
  if (!peer) peer = '127.0.0.1';
  // A proxy on this machine (`tailscale serve`, Caddy) connects from loopback, so every client it
  // forwards looked local and passed the local bypass. Trust X-Forwarded-For only from loopback.
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded && isLoopback(peer) ? forwarded : peer;
}

function isLoopback(ip: string): boolean {
  const v = ip.trim().toLowerCase();
  return v === '127.0.0.1' || v === '::1' || v === '::ffff:127.0.0.1';
}

export function isLocalNetwork(server: any, request: Request): boolean {
  return isLocalIp(remoteAddress(server, request));
}

function signatureFor(value: string): string {
  return createHmac('sha256', SESSION_SECRET).update(value).digest('hex');
}

function safeCompare(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left);
  const rightBuf = Buffer.from(right);
  return leftBuf.length === rightBuf.length && timingSafeEqual(leftBuf, rightBuf);
}

function encodePayload(payload: SessionPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodePayload(value: string): SessionPayload | null {
  try {
    const payload = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (typeof payload?.exp !== 'number' || typeof payload?.tenant !== 'string') return null;
    return payload;
  } catch {
    return null;
  }
}

function verifyLegacySessionToken(token: string, tenantId: string): boolean {
  if (tenantId !== DEFAULT_TENANT_ID) return false;
  const colonIdx = token.indexOf(':');
  if (colonIdx === -1) return false;
  const expiresStr = token.substring(0, colonIdx);
  const signature = token.substring(colonIdx + 1);
  const expires = parseInt(expiresStr, 10);
  if (isNaN(expires) || expires < Date.now()) return false;

  return safeCompare(signature, signatureFor(expiresStr));
}

export function usablePassword(value: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  return value.trim().length > 0 ? value : null;
}

export async function passwordMatches(password: string, hash: string): Promise<boolean> {
  try {
    return await Bun.password.verify(password, hash);
  } catch {
    return false;
  }
}

export function generateSessionToken(tenantId = activeTenantId()): string {
  const payload = encodePayload({ exp: Date.now() + SESSION_DURATION_MS, tenant: tenantId });
  return `v2.${payload}.${signatureFor(payload)}`;
}

export function verifySessionToken(token: string, tenantId = activeTenantId()): boolean {
  if (!token) return false;
  if (!token.startsWith('v2.')) return verifyLegacySessionToken(token, tenantId);

  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [, payloadPart, signature] = parts;
  if (!payloadPart || !signature || !safeCompare(signature, signatureFor(payloadPart))) return false;
  const payload = decodePayload(payloadPart);
  if (!payload || payload.exp < Date.now()) return false;
  return payload.tenant === tenantId;
}

export function isAuthenticated(
  server: any,
  request: Request,
  sessionValue: string | undefined,
): boolean {
  const authEnabled = getScopedSetting('auth_enabled') === 'true';
  if (!authEnabled) return true;

  const localBypass = getScopedSetting('auth_local_bypass') !== 'false';
  if (localBypass && isLocalNetwork(server, request)) return true;

  return verifySessionToken(sessionValue || '', activeTenantId());
}

export const authRoutes = new Elysia({ prefix: '/api/auth' })
  .use(statusRoute)
  .use(loginRoute)
  .use(logoutRoute)
  .use(passkeyRoutes);

export * from './model.ts';
