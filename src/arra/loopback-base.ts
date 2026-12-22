/**
 * Is an API base URL on this machine (#3383)? Used before a client attaches the server's master token:
 * the base can come from a repo-local .arra/config.json or --at, so a non-loopback host must never get it.
 * Only the literal hosts count (127.0.0.0/8, ::1, localhost); a name like evil.localhost does not count.
 */
export function isLoopbackBase(base: string | null | undefined): boolean {
  if (!base) return false;
  let host: string;
  try { host = new URL(base).hostname.toLowerCase(); } catch { return false; }
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host === 'localhost' || host === '::1') return true;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return !!m && [m[1], m[2], m[3]].every((n) => Number(n) <= 255);
}
