/**
 * Managing the plugin indexes from the Available tab: register one, remove one, switch the public default
 * (POST/DELETE /api/plugins/indexes, PUT /api/plugins/indexes/default). Only the NAME of an environment variable is ever
 * sent for a private index's token; the token itself has no field anywhere.
 */
import { API_BASE } from '../api/oracle';

async function send(method: string, path: string, body?: unknown): Promise<void> {
  const res = await fetch(`${API_BASE}/plugins/indexes${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (res.ok) return;
  const json = await res.json().catch(() => ({}));
  throw new Error(json?.error ?? `${method} plugins/indexes${path}: ${res.status}`);
}

/** `tokenEnv` is optional and empty means none. */
export const addIndex = (entry: { name: string; url: string; tokenEnv?: string }) =>
  send('POST', '', { name: entry.name.trim(), url: entry.url.trim(), ...(entry.tokenEnv?.trim() ? { tokenEnv: entry.tokenEnv.trim() } : {}) });

/** The public default is not deleted, it is switched off; every other index is deleted by name. */
export const removeIndex = (name: string) =>
  name === 'default' ? send('PUT', '/default', { include: false }) : send('DELETE', `/${encodeURIComponent(name)}`);

export const restoreDefaultIndex = () => send('PUT', '/default', { include: true });
