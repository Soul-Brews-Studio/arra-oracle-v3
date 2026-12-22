/**
 * One HTTP fetch of a plugin index file, checked and parsed. Throws a short reason on any failure.
 *
 * A private index sends `Authorization: Bearer <token>` to its own origin and nowhere else: redirects are followed by
 * hand, and one that leaves the origin (another host, port or scheme) is refused with the token unsent. A token is also
 * never sent over plain http to anything but loopback. A private raw GitHub file,
 * `https://raw.githubusercontent.com/<owner>/<repo>/<branch>/index.json`, accepts a bearer token (a fine-grained or
 * classic personal access token with read access to the repo).
 */
import { askDirectly, isLoopbackBase } from '@/arra/loopback-base.ts';
import { parseIndexEntries, type IndexEntry } from './index-parse.ts';

const FETCH_TIMEOUT_MS = 5000;
const MAX_BYTES = 1_000_000;
const MAX_REDIRECTS = 3;

/** `text` with every copy of the secret masked. */
export const mask = (value: string, secret?: string): string => (secret ? value.split(secret).join('***') : value);

export async function fetchIndex(url: string, token?: string): Promise<{ entries: IndexEntry[]; skipped: number }> {
  if (!/^https?:\/\//i.test(url)) throw new Error('a plugin index URL must be an http(s) URL');
  const origin = new URL(url).origin;
  if (token && !url.toLowerCase().startsWith('https:') && !isLoopbackBase(url)) {
    throw new Error('refusing to send a token over plain http');
  }
  if (token) askDirectly(url); // an index on this machine: the token does not go to the proxy of this process
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const headers: Record<string, string> = { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  let current = url;
  let res = await fetch(current, { signal, headers, redirect: 'manual' });
  for (let hop = 0; res.status >= 300 && res.status < 400 && res.headers.get('location'); hop++) {
    if (hop >= MAX_REDIRECTS) throw new Error('too many redirects');
    const next = new URL(res.headers.get('location')!, current);
    if (!/^https?:$/.test(next.protocol)) throw new Error('redirected to a non-http URL');
    if (token && next.origin !== origin) throw new Error('redirected to another host; refused, the token was not sent there');
    current = next.href;
    res = await fetch(current, { signal, headers, redirect: 'manual' });
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.text();
  if (body.length > MAX_BYTES) throw new Error('index is larger than 1 MB');
  let json: unknown;
  try { json = JSON.parse(body); } catch { throw new Error('index is not JSON'); }
  const parsed = parseIndexEntries(json);
  if (!parsed) throw new Error('index is malformed (expected {"version":1,"plugins":[...]})');
  return parsed;
}
