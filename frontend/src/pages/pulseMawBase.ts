// Where Pulse asks maw for tmux sessions. The page's own scheme is used, so an https page never asks for http
// (the browser blocks that as mixed content). `localStorage['arra:maw-base']` overrides the default, unless it would do the same.
export const MAW_BASE_KEY = 'arra:maw-base';

type Loc = Pick<Location, 'protocol' | 'hostname'>;
type Store = Pick<Storage, 'getItem'> | null | undefined;

export function mawBase(loc: Loc, store?: Store): string {
  let saved: string | null = null;
  try { saved = store?.getItem(MAW_BASE_KEY) ?? null; } catch { /* storage blocked */ }
  const url = saved?.trim().replace(/\/+$/, '');
  if (url && /^https?:\/\//i.test(url) && !(loc.protocol === 'https:' && /^http:/i.test(url))) return url;
  return `${loc.protocol === 'https:' ? 'https:' : 'http:'}//${loc.hostname}:3456`;
}

/** The sessions URL Pulse asks, or null when asking can only fail: an https page with no `arra:maw-base` override has no TLS maw on :3456. */
export function mawSessionsUrl(loc: Loc, store?: Store): string | null {
  let saved: string | null = null;
  try { saved = store?.getItem(MAW_BASE_KEY) ?? null; } catch { /* storage blocked */ }
  const overridden = mawBase(loc, store) !== mawBase(loc, null);
  if (loc.protocol === 'https:' && !overridden && !saved?.trim()) return null;
  return `${mawBase(loc, store)}/api/sessions`;
}
