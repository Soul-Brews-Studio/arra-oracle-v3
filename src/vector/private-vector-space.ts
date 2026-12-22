/**
 * Is a private space switched on for its own vector store, and where is that store (#3436)? Pure: reads the environment
 * it is given, no disk, no network.
 *
 * Server environment only, never vector-server.json: that file can be changed over HTTP, so a switch in it could be
 * turned on, or its embedder pointed at another machine, by a request.
 *
 *   ORACLE_PRIVATE_VECTOR_SPACES   comma list of space ids; unset = off
 *   ORACLE_PRIVATE_EMBED_URL       the embedder on this machine, e.g. http://127.0.0.1:11434
 *   ORACLE_PRIVATE_EMBED_MODEL     its model; it must answer with 768 dimensions
 *
 * A space is on only when every rule below holds. Any other answer is "off" with a reason that names no id, path or URL.
 */
import os from 'node:os';
import path from 'node:path';
import { resolveDataDir } from '@/config/data-dir.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { parseTenantTokens } from '@/middleware/tenant.ts';

export type Env = Record<string, string | undefined>;
export const PRIVATE_VECTOR_DIMS = 768;
export const PRIVATE_VECTOR_ROOT = 'private-vectors';

/** Narrower than a space id on purpose: an id outside it is refused, not rewritten, so two ids never share a folder. */
const FOLDER_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
/** Bun's fetch sends even a loopback call through these, so the text would leave for the proxy. */
const PROXY_KEYS = ['http_proxy', 'https_proxy', 'all_proxy'];
/** An Ollama model with a cloud tag is served by the local address but runs on another machine. */
const CLOUD_MODEL = /[:-]cloud$/i;

export interface PrivateVectorSpace { id: string; dir: string; embedUrl: string; embedModel: string }
export type PrivateVectorRule = { on: true; space: PrivateVectorSpace } | { on: false; reason: string };

/** Every private store lies in here, and nothing else does. */
export const privateVectorRoot = (env: Env): string => path.join(path.resolve(resolveDataDir({ env, home: os.homedir() }).dir), PRIVATE_VECTOR_ROOT);

/** The ids as listed, in the normal form. Not privateSpaces(): that one drops `default` and `*` and names the other variable. */
export const listedSpaces = (env: Env): string[] => (env.ORACLE_PRIVATE_VECTOR_SPACES ?? '').split(',').map(canonicalSpaceId).filter(Boolean);

/** The origin of a plain http URL on 127.0.0.1 or ::1 with a port, else undefined. `localhost` is a name lookup: refused. */
export function loopbackOrigin(raw: string | undefined): string | undefined {
  let url: URL;
  try { url = new URL(raw?.trim() ?? ''); } catch { return undefined; }
  const plain = !url.username && !url.password && !url.search && !url.hash && url.pathname === '/';
  const here = url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  return url.protocol === 'http:' && here && url.port && plain ? url.origin : undefined;
}

function hasOwnToken(id: string, env: Env): boolean {
  try {
    const tokens = parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? '');
    return Object.hasOwn(tokens, id) && !!tokens[id];
  } catch { return false; }
}

export function privateVectorSpace(rawId: string, env: Env = process.env): PrivateVectorRule {
  const off = (reason: string): PrivateVectorRule => ({ on: false, reason });
  const id = canonicalSpaceId(rawId);
  if (!listedSpaces(env).includes(id)) return off('vector search is not switched on for this space');
  if (!isPrivateSpace(id, env.ORACLE_PRIVATE_SPACES ?? '')) return off('the space is not private');
  if (!hasOwnToken(id, env)) return off('the space has no token of its own');
  if (!FOLDER_ID.test(id)) return off('the space id cannot be a folder name');
  if (Object.entries(env).some(([key, value]) => PROXY_KEYS.includes(key.toLowerCase()) && value?.trim())) return off('an HTTP proxy is set for this server');
  if (env.BUN_CONFIG_VERBOSE_FETCH?.trim()) return off('verbose fetch logging is set for this server'); // Bun prints request bodies: the text
  const embedUrl = loopbackOrigin(env.ORACLE_PRIVATE_EMBED_URL);
  if (!embedUrl) return off('the private embedder is not a loopback address');
  const embedModel = env.ORACLE_PRIVATE_EMBED_MODEL?.trim();
  if (!embedModel) return off('the private embedder has no model');
  if (CLOUD_MODEL.test(embedModel)) return off('the private embedder model does not run on this machine');
  return { on: true, space: { id, dir: path.join(privateVectorRoot(env), id), embedUrl, embedModel } };
}

/** One line per listed space that stays off, for the server's own log at startup. */
export function privateVectorWarnings(env: Env): string[] {
  return listedSpaces(env).flatMap((id, index) => {
    const rule = privateVectorSpace(id, env);
    return rule.on ? [] : [`ORACLE_PRIVATE_VECTOR_SPACES entry ${index + 1} stays keyword-only: ${rule.reason}.`];
  });
}
