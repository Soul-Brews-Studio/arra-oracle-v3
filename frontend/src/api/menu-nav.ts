import { API_BASE } from './oracle';

/** Save the header menu (POST /api/menu/nav) and give back what the server kept; a refusal throws the server's own sentence. */
export async function saveNav<T>(body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}/menu/nav`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok) throw new Error(json?.error ?? `save ${res.status}`);
  return json as T;
}
