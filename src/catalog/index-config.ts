/**
 * Managing plugin-indexes.json without hand-editing it: add, remove, and turn the public default on or off. The file is
 * written whole and atomically (tmp + rename). It never holds a token: only `tokenEnv`, the NAME of an environment
 * variable, is accepted, and a body with any other field is refused. While ORACLE_PLUGIN_INDEX is set the env list
 * wins over the file, so changes would do nothing: they answer 409 instead.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isRecord, text } from './index-parse.ts';
import { DEFAULT_INDEX_NAME, envListSet, INDEXES_FILE, indexesFilePath } from './index-sources.ts';

/** Environment variable names the API accepts: upper case, so a pasted token (mixed case) is not mistaken for one. */
const API_ENV_NAME = /^[A-Z_][A-Z0-9_]{0,99}$/;
/** A server credential must never be named as an index's bearer: the next fetch would send its value to the index's host. */
export const SERVER_CREDENTIAL_ENV = /^(ORACLE_|ARRA_API|ARRA_ADMIN|ARRA_MCP|ARRA_TENANT)|MCP|MASTER|ADMIN|SECRET_KEY/;
export const INDEX_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const ENV_OVERRIDE_MESSAGE = `ORACLE_PLUGIN_INDEX is set and overrides ${INDEXES_FILE}: unset it to manage indexes here`;
export type Failure = { ok: false; status: 400 | 404 | 409; error: string };
export interface FileIndex { name: string; url: string; tokenEnv?: string }
interface Config { indexes: FileIndex[]; includeDefault: boolean }

const fail = (status: Failure['status'], error: string): Failure => ({ ok: false, status, error });
const hostOf = (url: string): string => { try { return new URL(url).host; } catch { return url; } };

/** The file as it stands (an absent file is the empty config), or why it cannot be used. */
export function readConfig(): { ok: true; config: Config } | Failure {
  let raw: string;
  try { raw = readFileSync(indexesFilePath(), 'utf8'); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, config: { indexes: [], includeDefault: true } };
    return fail(409, `${INDEXES_FILE} cannot be read: ${(error as Error).message}`);
  }
  try {
    const json: unknown = JSON.parse(raw);
    if (!isRecord(json) || (json.indexes !== undefined && !Array.isArray(json.indexes))) throw new Error('expected {"indexes":[...]}');
    const indexes = (Array.isArray(json.indexes) ? json.indexes : []).flatMap((item): FileIndex[] => {
      const url = isRecord(item) ? text(item.url, 2000) : '';
      if (!isRecord(item) || !url) return [];
      const name = text(item.name, 64);
      const tokenEnv = text(item.tokenEnv, 200);
      return [{ name, url, ...(tokenEnv ? { tokenEnv } : {}) }];
    });
    return { ok: true, config: { indexes, includeDefault: json.includeDefault !== false } };
  } catch (error) {
    return fail(409, `${INDEXES_FILE} is not valid (${(error as Error).message}); fix or remove it first`);
  }
}

function writeConfig(config: Config): void {
  const path = indexesFilePath();
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ indexes: config.indexes.map((i) => ({ ...i, name: i.name || undefined })), includeDefault: config.includeDefault }, null, 2)}\n`);
  renameSync(tmp, path);
}

const effectiveName = (index: FileIndex): string => index.name || hostOf(index.url);

/** `{ name, url, tokenEnv? }` checked. A field named token (or anything else unexpected) is refused, its value never echoed. */
export function checkNewIndex(body: unknown): { ok: true; index: FileIndex & { name: string } } | Failure {
  if (!isRecord(body)) return fail(400, 'expected { name, url, tokenEnv? }');
  for (const key of Object.keys(body)) {
    if (['name', 'url', 'tokenEnv'].includes(key)) continue;
    const secret = /token|secret|password|authorization|bearer|key/i.test(key);
    return fail(400, `unexpected field "${key.slice(0, 40)}"${secret ? ': a token is never accepted here, only tokenEnv, the name of an environment variable that holds it' : ' (allowed: name, url, tokenEnv)'}`);
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!INDEX_NAME.test(name)) return fail(400, 'name must be lowercase letters, digits and dashes (1-64), like a plugin name');
  if (name === DEFAULT_INDEX_NAME) return fail(400, `the name "${DEFAULT_INDEX_NAME}" is the public default index; switch it with the default action`);
  let url: URL;
  try { url = new URL(typeof body.url === 'string' ? body.url.trim() : ''); } catch { return fail(400, 'url must be an http(s) URL'); }
  if (!/^https?:$/.test(url.protocol)) return fail(400, 'url must be an http(s) URL');
  if (url.username || url.password || url.search || url.hash) return fail(400, 'url must not carry credentials, a query or a fragment: put a token in an environment variable and name it with tokenEnv');
  const tokenEnv = body.tokenEnv === undefined || body.tokenEnv === null || body.tokenEnv === '' ? '' : body.tokenEnv;
  if (tokenEnv !== '' && (typeof tokenEnv !== 'string' || !API_ENV_NAME.test(tokenEnv))) return fail(400, 'tokenEnv must be the NAME of an environment variable (upper case letters, digits, underscore), never the token itself');
  if (tokenEnv !== '' && SERVER_CREDENTIAL_ENV.test(tokenEnv)) return fail(400, 'tokenEnv names a server credential (ORACLE_*, ARRA_API*, ARRA_ADMIN*, ARRA_MCP*, ARRA_TENANT*, *MCP*, *MASTER*, *ADMIN*, *SECRET_KEY*); use a variable of its own for the index, e.g. FLEET_INDEX_TOKEN');
  return { ok: true, index: { name, url: url.href, ...(tokenEnv ? { tokenEnv } : {}) } };
}

export function addIndex(body: unknown): { ok: true; name: string; url: string; private: boolean } | Failure {
  if (envListSet()) return fail(409, ENV_OVERRIDE_MESSAGE);
  const checked = checkNewIndex(body);
  if (!checked.ok) return checked;
  const read = readConfig();
  if (!read.ok) return read;
  const { index } = checked;
  const clash = read.config.indexes.find((have) => effectiveName(have) === index.name || have.url === index.url);
  if (clash) return fail(409, clash.url === index.url ? `that url is already registered as "${effectiveName(clash)}"` : `an index named "${index.name}" already exists`);
  writeConfig({ ...read.config, indexes: [...read.config.indexes, index] });
  return { ok: true, name: index.name, url: index.url, private: !!index.tokenEnv };
}

export function removeIndex(name: unknown): { ok: true; name: string } | Failure {
  if (envListSet()) return fail(409, ENV_OVERRIDE_MESSAGE);
  const wanted = typeof name === 'string' ? name.trim() : '';
  if (wanted === DEFAULT_INDEX_NAME) return fail(400, 'the public default index is switched off with the default action (include: false), not removed');
  const read = readConfig();
  if (!read.ok) return read;
  if (!read.config.indexes.some((have) => effectiveName(have) === wanted)) return fail(404, `no index named "${wanted.slice(0, 64)}" in ${INDEXES_FILE}`);
  writeConfig({ ...read.config, indexes: read.config.indexes.filter((have) => effectiveName(have) !== wanted) });
  return { ok: true, name: wanted };
}

export function setIncludeDefault(include: unknown): { ok: true; includeDefault: boolean } | Failure {
  if (envListSet()) return fail(409, ENV_OVERRIDE_MESSAGE);
  if (typeof include !== 'boolean') return fail(400, 'include must be true or false');
  const read = readConfig();
  if (!read.ok) return read;
  writeConfig({ ...read.config, includeDefault: include });
  return { ok: true, includeDefault: include };
}
