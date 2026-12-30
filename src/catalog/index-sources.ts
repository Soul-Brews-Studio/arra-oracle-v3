/**
 * Where the plugin index URLs come from, in this order of precedence:
 *
 *   1. `ORACLE_PLUGIN_INDEX`: one URL, or several separated by commas or whitespace. Those and nothing else.
 *   2. `<oracle data dir>/plugin-indexes.json`: `{ "indexes": [{ "name": "fleet", "url": "https://…/index.json",
 *      "tokenEnv": "ARRA_PLUGIN_INDEX_TOKEN_FLEET" }], "includeDefault": true }`. `name` defaults to the URL's host.
 *      `tokenEnv` names the environment variable that holds that index's bearer token (the file never holds a token;
 *      see index-fetch.ts). `includeDefault` defaults to true and appends the public default index LAST.
 *   3. The public default index alone.
 *
 * Sources keep their order: it decides which index wins when two list the same plugin.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isRecord, text } from './index-parse.ts';
import { resolveDataDir } from '../config/data-dir.ts';

export const DEFAULT_PLUGIN_INDEX = 'https://raw.githubusercontent.com/Soul-Brews-Studio/arra-plugins/main/index.json';
export const DEFAULT_INDEX_NAME = 'default';
export const INDEXES_FILE = 'plugin-indexes.json';

/** `origin`: where the source came from (the env list, plugin-indexes.json, or the built-in default). */
export interface IndexSource { name: string; url: string; origin: 'env' | 'file' | 'default'; tokenEnv?: string }
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
/** Only a variable made for it is sent to an index's host, so no other token of this server's environment can be named. Judged when an index is saved and when it is asked. */
export const INDEX_TOKEN_PREFIX = 'ARRA_PLUGIN_INDEX_TOKEN_';
export const isIndexTokenEnv = (name: string): boolean => name.startsWith(INDEX_TOKEN_PREFIX) && /^[A-Z0-9_]{1,76}$/.test(name.slice(INDEX_TOKEN_PREFIX.length));
/** The env list wins over the file: true when ORACLE_PLUGIN_INDEX names at least one URL. */
export const envListSet = (): boolean => (process.env.ORACLE_PLUGIN_INDEX ?? '').split(/[\s,]+/).some(Boolean);

let defaultOverride: string | null = null;
/** Tests only: point the public default index at a stand-in server. `null` puts the real one back. */
export function setDefaultIndexUrl(url: string | null): void { defaultOverride = url; }
export const defaultIndexUrl = (): string => defaultOverride ?? DEFAULT_PLUGIN_INDEX;

export function indexDataDir(): string {
  return resolveDataDir({ env: process.env, home: homedir() }).dir;
}
export const indexesFilePath = (): string => join(indexDataDir(), INDEXES_FILE);

/** The URL without credentials, query or fragment: safe to show in an answer, a warning or a cache key. */
export function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.username = ''; parsed.password = ''; parsed.search = ''; parsed.hash = '';
    return parsed.href;
  } catch { return url.slice(0, 200); }
}

const hostOf = (url: string): string => { try { return new URL(url).host || 'index'; } catch { return 'index'; } };

/** The file's raw content, `null` when absent; a broken file is a warning, never a throw. */
function readIndexesFile(warnings: string[]): { indexes: unknown[]; includeDefault: boolean } | null {
  let raw: string;
  try { raw = readFileSync(indexesFilePath(), 'utf8'); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') warnings.push(`${INDEXES_FILE} not read: ${(error as Error).message}`);
    return null;
  }
  try {
    const json: unknown = JSON.parse(raw);
    if (!isRecord(json) || (json.indexes !== undefined && !Array.isArray(json.indexes))) throw new Error('expected {"indexes":[...]}');
    return { indexes: Array.isArray(json.indexes) ? json.indexes : [], includeDefault: json.includeDefault !== false };
  } catch (error) {
    warnings.push(`${INDEXES_FILE} ignored (${(error as Error).message}); using the default index`);
    return null;
  }
}

export function pluginIndexSources(): { sources: IndexSource[]; warnings: string[] } {
  const warnings: string[] = [];
  const sources: IndexSource[] = [];
  const names = new Set<string>();
  const urls = new Set<string>();
  const add = (origin: IndexSource['origin'], url: string, name?: string, tokenEnv?: string): void => {
    if (urls.has(url)) return;
    urls.add(url);
    const base = name || hostOf(url);
    let unique = base;
    for (let n = 2; names.has(unique); n++) unique = `${base}-${n}`;
    names.add(unique);
    sources.push({ name: unique, url, origin, ...(tokenEnv ? { tokenEnv } : {}) });
  };

  const fromEnv = (process.env.ORACLE_PLUGIN_INDEX ?? '').split(/[\s,]+/).filter(Boolean);
  if (fromEnv.length) { fromEnv.forEach((url) => add('env', url)); return { sources, warnings }; }

  const file = readIndexesFile(warnings);
  if (!file) { add('default', defaultIndexUrl(), DEFAULT_INDEX_NAME); return { sources, warnings }; }
  file.indexes.forEach((item, i) => {
    const url = isRecord(item) ? text(item.url, 2000) : '';
    if (!url) { warnings.push(`${INDEXES_FILE}: entry ${i + 1} has no url; skipped`); return; }
    const tokenEnv = isRecord(item) ? text(item.tokenEnv, 200) : '';
    // A bad tokenEnv is dropped without being echoed: someone may have pasted the token itself there.
    if (tokenEnv && !ENV_NAME.test(tokenEnv)) warnings.push(`${INDEXES_FILE}: entry ${i + 1} has a tokenEnv that is not a variable name; fetched without a token`);
    add('file', url, isRecord(item) ? text(item.name, 64) : undefined, ENV_NAME.test(tokenEnv) ? tokenEnv : undefined);
  });
  if (file.includeDefault) add('default', defaultIndexUrl(), DEFAULT_INDEX_NAME);
  return { sources, warnings };
}
