// Pulse asks the plugin catalog before it asks for the feed: no `feed` plugin, no request (and no red 404 in the console).
import { API_BASE } from '../api/oracle';

/** True when the catalog lists an enabled plugin `feed`. Accepts `{plugins}`, `{data:{plugins}}` or a bare list; anything else is false. */
export function feedInstalled(json: unknown): boolean {
  try {
    const j = json as any;
    const list = [j, j?.plugins, j?.data, j?.data?.plugins].find(Array.isArray);
    return !!list?.some((p: any) => p?.name === 'feed' && p?.enabled === true);
  } catch { return false; }
}

let gate: Promise<boolean> | null = null;
/** Asked once per page load. A failed catalog request answers true, so the feed is tried as before (its 404 still sets feedMissing). */
export function feedReady(): Promise<boolean> {
  gate ??= fetch(`${API_BASE}/plugins/catalog`)
    .then((r) => (r.ok ? r.json().then(feedInstalled) : true))
    .catch(() => true);
  return gate;
}
