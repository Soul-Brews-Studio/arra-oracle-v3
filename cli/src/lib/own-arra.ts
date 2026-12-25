/**
 * Which arra answers.
 *
 * Your own arra lives in ~/arra, or in ~/arra-notes where ~/arra is something else already. Its .arra/arra.json names the `folders` it reads. (A folder
 * that `arra init` made has such a file too, without `folders`: it is not meant here, and nothing changes in it.) What is typed after `arra` goes
 *
 *   to the own arra, always, when it is one of its words: a question, `remember`, `again` ... (commands/own.ts);
 *   where it always went, when it is an older command (search, learn, list, status ...):
 *     1. to what is named: ORACLE_API, --at, the default server of a project's .arra/config.json, a data folder in the shell
 *     2. to the own arra, when you stand in its folder
 *     3. to the default server of your settings, or to NEO_ARRA_API
 *     4. to the own arra, unless this machine had another one when it was made (`apart`)
 *     5. to the server at port 47778
 *
 * Reads files only, and imports nothing that reads the settings: src/config.ts takes them from the environment once, at its import. What is written there
 * before that is in name-arra.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseAtFlag, resolveOracleApiBase } from './config.ts';

export type Env = Record<string, string | undefined>;
export interface OwnArra {
  root: string;
  dataDir: string;
  /** It names the folders it reads: one of your own, and not one that `arra init` made. */
  own: boolean;
  /** This machine had another arra when this one was made: the older commands go on asking that one, except in this one's folder. */
  apart: boolean;
  /** Others ask it through a server (`arra init --hub`): so do the older commands. */
  hub: boolean;
}

export const homeFolder = (env: Env = process.env): string => env.HOME?.trim() || env.USERPROFILE?.trim() || '/';
const real = (place: string) => { try { return fs.realpathSync(place); } catch { return path.resolve('/', place); } };
const isInside = (place: string, folder: string) => `${real(place)}/`.startsWith(`${real(folder)}/`);
const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code ?? '';

interface Settings { folders?: unknown; apart?: unknown; hub?: unknown }
export const settingsFile = (root: string): string => path.join(root, '.arra', 'arra.json');
/** Null: there is no such file. `unreadable`: there is one, and nobody can say what stands in it. */
function settingsOf(root: string): Settings | 'unreadable' | null {
  try {
    const said: unknown = JSON.parse(fs.readFileSync(settingsFile(root), 'utf8'));
    return said && typeof said === 'object' ? said : 'unreadable';
  } catch (error) { return ['ENOENT', 'ENOTDIR'].includes(codeOf(error)) ? null : 'unreadable'; }
}

/** The arra that lives in this folder. Null: none does. */
export function arraIn(root: string): OwnArra | 'unreadable' | null {
  const said = settingsOf(root);
  if (!said || said === 'unreadable') return said;
  return { root, dataDir: path.join(root, '.arra'), own: Array.isArray(said.folders), apart: said.apart === true, hub: !!said.hub };
}

/** An own arra's folder, or what is left of one whose settings are gone: its index, or the notes that were told. */
export function isOurs(root: string): boolean {
  const said = settingsOf(root);
  if (said) return said === 'unreadable' || Array.isArray(said.folders);
  return ['.arra/oracle.db', 'told'].some((name) => fs.existsSync(path.join(root, name)));
}

/** Nobody keeps anything there. (Finder leaves a .DS_Store behind, a start that was interrupted an .arra without settings.) */
export function isFree(root: string): boolean {
  if (settingsOf(root)) return false;
  try { return fs.readdirSync(root).every((name) => name === '.DS_Store' || name === '.arra'); } catch (error) { return codeOf(error) === 'ENOENT'; }
}

/** Where the own arra lives, or would live: what is told and what came from other machines in plain sight, the index hidden in .arra. */
export function ownRoot(env: Env = process.env): string {
  const [first, second] = ['arra', 'arra-notes'].map((name) => path.join(homeFolder(env), name)) as [string, string];
  return isOurs(first) || (isFree(first) && !isOurs(second)) ? first : second;
}

function ownOne(env: Env): OwnArra | null {
  const found = arraIn(ownRoot(env));
  return found && found !== 'unreadable' && found.own ? found : null;
}

/** Does the environment name a data folder, and another one than this arra's? A DATABASE_URL of some other program (postgres://...) names none. */
export function namesAnother(env: Env, { root, dataDir }: Pick<OwnArra, 'root' | 'dataDir'>): boolean {
  const places = [[env.ORACLE_DATA_DIR, dataDir], [env.ORACLE_REPO_ROOT, root], [env.ORACLE_DB_PATH, path.join(dataDir, 'oracle.db')]] as const;
  if (places.some(([named, ours]) => named?.trim() && real(named.trim()) !== real(ours))) return true;
  return /^(?:file:|sqlite3?:|[^:]+$)/.test(env.DATABASE_URL?.trim() ?? '');
}

/** The own arra, when it answers an older command typed here. Null: the command goes where it always went. */
export function ownArra(cwd = process.cwd(), env: Env = process.env): OwnArra | null {
  const own = ownOne(env);
  if (!own || own.hub || namesAnother(env, own)) return null;
  let source: string;
  try { source = resolveOracleApiBase({ at: parseAtFlag(), cwd, env: env as NodeJS.ProcessEnv }).source; } catch { return null; } // the command itself says why
  if (source === 'ORACLE_API' || source === '--at' || source === 'project') return null;
  return isInside(cwd, own.root) || (source === 'default' && !own.apart) ? own : null;
}

/** The same for `arra mcp`, which never took a server from a project's file or from your settings, only from the environment. */
export function ownArraForAgent(cwd = process.cwd(), env: Env = process.env): OwnArra | null {
  const own = ownOne(env);
  if (!own || namesAnother(env, own) || env.ORACLE_HTTP_URL?.trim() || env.ORACLE_API?.trim()) return null;
  return isInside(cwd, own.root) || (!own.apart && !env.NEO_ARRA_API?.trim()) ? own : null;
}
