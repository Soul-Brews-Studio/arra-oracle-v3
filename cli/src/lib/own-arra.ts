/**
 * Which arra a command speaks with when nothing names one:
 *
 *   1. what is named wins, as ever: ORACLE_API, --at, the default of a project's .arra/config.json, a data folder in the shell
 *   2. the folder you stand in, when it or one above it is an arra's own folder (it has .arra/arra.json)
 *   3. as ever: the default server of your settings, NEO_ARRA_API
 *   4. your own arra in ~/arra, unless this machine had another one when it was made (`apart`: it answers in its folder only)
 *   5. as ever: the server at port 47778
 *
 * Without an .arra/arra.json there is no 2 and no 4, and everything is as it was. Reads only, and imports nothing that opens a database.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from '../../../src/config/data-dir.ts';
import { tokenFetch } from '../../../src/arra/loopback-base.ts';
import { DEFAULT_ORACLE_API, parseAtFlag, resolveOracleApiBase } from './config.ts';

type Env = Record<string, string | undefined>;
export interface OwnArra { root: string; dataDir: string; apart: boolean }

export const homeFolder = (env: Env = process.env) => env.HOME?.trim() || env.USERPROFILE?.trim() || '.';
const filled = (dir: string) => { try { return fs.readdirSync(dir).length > 0; } catch { return false; } };
/** Where an own arra lives: told notes and what came from other machines in plain sight, the index hidden in .arra. A ~/arra that is something else is left alone. */
export function ownRoot(env: Env = process.env): string {
  const [first, second] = ['arra', 'arra-notes'].map((name) => path.join(homeFolder(env), name)) as [string, string];
  return arraIn(first) || (!filled(first) && !arraIn(second)) ? first : second;
}

function arraIn(root: string): OwnArra | null {
  const dataDir = path.join(root, '.arra'); // arra.json, not .arra alone: ~/.arra holds plugins on machines that have some
  try {
    const said = JSON.parse(fs.readFileSync(path.join(dataDir, 'arra.json'), 'utf8')) as { apart?: boolean; hub?: unknown };
    return said.hub ? null : { root, dataDir, apart: said.apart === true }; // a hub is a server that others ask: its commands go on asking it
  } catch { return null; }
}
export function nearestArra(from: string): OwnArra | null {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const found = arraIn(dir);
    if (found || dir === path.dirname(dir)) return found;
  }
}
const real = (dir: string) => { try { return fs.realpathSync(dir); } catch { return path.resolve(dir); } };

export function ownArra(cwd = process.cwd(), env: Env = process.env): OwnArra | null {
  let source: string;
  try { source = resolveOracleApiBase({ at: parseAtFlag(), cwd, env: env as NodeJS.ProcessEnv }).source; } catch { return null; } // an unknown --at: the command says so itself
  if (source === 'ORACLE_API' || source === '--at' || source === 'project') return null;
  const own = nearestArra(cwd) ?? (source === 'default' ? arraIn(ownRoot(env)) : null);
  if (!own || (own.apart && !`${real(cwd)}/`.startsWith(`${real(own.root)}/`))) return null;
  if (env.ORACLE_DB_PATH?.trim() || env.DATABASE_URL?.trim()) return null;
  return env.ORACLE_DATA_DIR?.trim() && real(env.ORACLE_DATA_DIR) !== real(own.dataDir) ? null : own;
}

/** Names the own arra in the environment. Before src/config.ts is imported: it reads the names once, at import. */
export function enterOwnArra(env: Env = process.env, cwd = process.cwd()): OwnArra | null {
  const own = ownArra(cwd, env);
  if (!own) return null;
  env.ORACLE_DATA_DIR = own.dataDir;
  if (!env.ORACLE_REPO_ROOT?.trim()) env.ORACLE_REPO_ROOT = own.root;
  delete env.NEO_ARRA_API; // the MCP process would ask that server, and the commands beside it this arra
  return own;
}

/** Does this machine have an arra of the older kind? Where it is, or null. Asked once, when an own arra is about to be made. */
export async function otherArra(env: Env = process.env): Promise<string | null> {
  const { dir } = resolveDataDir({ env, home: homeFolder(env) });
  if (fs.existsSync(path.join(dir, 'oracle.db'))) return `in ${dir.replace(homeFolder(env), '~')}`;
  const named = resolveOracleApiBase({ env: env as NodeJS.ProcessEnv });
  if (named.source !== 'default') return `at ${named.url}`;
  try { await tokenFetch(`${DEFAULT_ORACLE_API}/api/v1/ping`, { signal: AbortSignal.timeout(300) }); return `at ${DEFAULT_ORACLE_API}`; } catch { return null; }
}
