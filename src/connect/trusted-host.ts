/**
 * Is the Host header one the `tailscale serve` relay, or this machine, would carry (#3388)?
 *
 * The Tailscale identity headers are trusted only from a loopback peer. A page in the owner's own browser is a loopback peer too, and it
 * can set those headers on a same-origin fetch; what it cannot choose is Host, which stays the name the page was loaded from. So the
 * identity counts only when Host is:
 *   - absent (an in-process call; every real HTTP/1.1 client and every browser sends one). A Host that is present but blank is refused,
 *   - loopback (`localhost`, `127.x`, `[::1]`),
 *   - a `*.ts.net` name (MagicDNS / the serve certificate name),
 *   - a tailnet address (100.64.0.0/10, fd7a:115c:a1e0::/48),
 *   - or listed in ARRA_TRUSTED_HOSTS (comma separated host names, no port: a MagicDNS short name, a custom domain).
 * Assumption: `tailscale serve` forwards the Host the client sent.
 */
import { isLoopbackBase } from '../arra/loopback-base.ts';

type Env = Record<string, string | undefined>;

export function trustedHosts(env: Env = process.env): string[] {
  return (env.ARRA_TRUSTED_HOSTS ?? '').split(',').map((host) => host.trim().toLowerCase().replace(/\.$/, '')).filter(Boolean);
}

/** The host name of a Host header value (lower case, no port, no brackets, no trailing dot), or null when it is not a plain host[:port]. */
export function hostNameOf(value: string): string | null {
  const raw = value.trim();
  if (!raw || !/^[a-z0-9.\-:[\]]+$/i.test(raw)) return null;
  let host: string;
  try { host = new URL(`http://${raw}`).hostname.toLowerCase(); } catch { return null; }
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  return host.replace(/\.$/, '') || null;
}

function isTailnetAddress(host: string): boolean {
  if (host.startsWith('fd7a:115c:a1e0:')) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m || m.slice(1).some((n) => Number(n) > 255)) return false;
  return Number(m[1]) === 100 && Number(m[2]) >= 64 && Number(m[2]) <= 127;
}

export function isIdentityHostTrusted(headers: Headers, env: Env = process.env): boolean {
  const value = headers.get('host');
  if (value === null) return true;
  const host = hostNameOf(value);
  if (!host) return false;
  if (isLoopbackBase(`http://${value.trim()}`)) return true;
  if (host.endsWith('.ts.net') && host.length > '.ts.net'.length) return true;
  return isTailnetAddress(host) || trustedHosts(env).includes(host);
}
