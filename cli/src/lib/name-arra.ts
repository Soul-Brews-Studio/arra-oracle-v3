/**
 * Which arra this process is. src/config.ts reads the environment once, when it is imported, and creates the data folder that is named there: so the arra
 * is written into the environment before anything imports it. (tests/cli/own/start-leaves-nothing-behind.test.ts: the program loads without it.)
 */
import path from 'node:path';
import { quietly } from '../../../src/own/app.ts';
import { homeFolder, namesAnother, ownArra, ownRoot, type Env, type OwnArra } from './own-arra.ts';

const NAMES = /^(?:ORACLE_|ARRA_|NEO_ARRA_)|^(?:DATABASE_URL|VECTOR_URL|EMBEDDER_TYPE|PORT)$/;
/** What a shell says to every arra of this person, or about this machine. */
const KEPT = /^(?:ORACLE_(?:PRIVATE_SPACES|READ_ONLY|LOG_TARGET)|ARRA_(?:EMBEDDERS|VERBOSE|FORCE_AVX|CPU_FLAGS|TEST_PRELOAD))$/;
const SERVERS = ['ORACLE_API', 'ORACLE_HTTP_URL', 'NEO_ARRA_API', 'ARRA_AT'];
/** Who may ask a server, and in which space. An own arra has one person and is asked in its own process: a key could only shut them out. */
const DOORS = /^(?:ORACLE|ARRA)_.*(?:TOKEN|TENANT|API_KEY|SECRET)/;
const drop = (env: Env, which: (name: string) => boolean) => { for (const name of Object.keys(env)) if (which(name)) delete env[name]; };

/**
 * Names this arra and no other. When the shell speaks to another one, nothing of what it says there is for this one: with the name of its vector folder the
 * vectors of these notes would be written over there.
 */
export function nameArra(arra: OwnArra, env: Env = process.env): void {
  const speaksToAnother = arra.apart || namesAnother(env, arra) || SERVERS.some((name) => env[name]?.trim());
  if (speaksToAnother) drop(env, (name) => NAMES.test(name) && !KEPT.test(name));
  drop(env, (name) => DOORS.test(name) || [...SERVERS, 'ORACLE_DB_PATH', 'DATABASE_URL', 'ORACLE_PORT', 'PORT'].includes(name));
  Object.assign(env, { ORACLE_DATA_DIR: arra.dataDir, ORACLE_REPO_ROOT: arra.root });
}

/** Loads SQLite too, and says on a Mac without Homebrew what that one cannot do: nothing a person has to know. */
const readSettings = () => quietly(() => import('../../../src/config.ts'));

/** From here on this process is this arra: its settings are read now. Were they read before, they are another one's and its index would be written: refused. */
export async function beArra(arra: OwnArra): Promise<void> {
  const { NODE_ENV, ARRA_TEST_PRELOAD } = process.env;
  if (NODE_ENV === 'test' && !ARRA_TEST_PRELOAD) throw new Error('NODE_ENV is "test" here, and a test must not touch your notes. Type: unset NODE_ENV');
  nameArra(arra);
  const { DB_PATH, REPO_ROOT } = await readSettings();
  if (DB_PATH === path.join(arra.dataDir, 'oracle.db') && REPO_ROOT === arra.root) return;
  throw new Error(`This is a fault of the program: it would have opened ${DB_PATH}. Nothing was done.`);
}

/** For work that needs no arra (`arra pack ~/notes`): the settings are read, and nothing is created. (A data folder that is not there would be.) */
export async function beNobody(): Promise<void> {
  nameArra({ root: ownRoot(), dataDir: homeFolder(), own: false, apart: true, hub: false });
  await readSettings();
}

/** For an older command, before it runs: the own arra is named when it is the one that answers here. */
export function enterOwnArra(cwd = process.cwd(), env: Env = process.env): void {
  const own = ownArra(cwd, env);
  if (!own) return;
  // NEO_ARRA_API: you stand in its folder, so that server is not meant. DATABASE_URL: some other program's, one that names an arra is another arra
  drop(env, (name) => DOORS.test(name) || name === 'NEO_ARRA_API' || name === 'DATABASE_URL');
  Object.assign(env, { ORACLE_DATA_DIR: own.dataDir, ORACLE_REPO_ROOT: own.root });
}
