/**
 * Which arra this process is. src/config.ts reads the environment once, when it is imported, and creates the data folder that is named there: so the arra
 * is written into the environment before anything imports it. (tests/cli/own/start-leaves-nothing-behind.test.ts: the program loads without it.)
 */
import path from 'node:path';
import { quietly } from '../../../src/own/app.ts';
import { NO_SIDE_LISTS } from '../../../src/search/side-lists.ts';
import { HALF_FLOATS } from '../../../src/vector/adapters/lancedb-table.ts';
import { homeFolder, ownArra, ownRoot, type Env, type OwnArra } from './own-arra.ts';

/** What a shell says to the server it was set up for: where its data lies, which embedder, whose keys, which port. */
const NAMES = /^(?:ORACLE_|ARRA_|NEO_ARRA_)|^(?:DATABASE_URL|EMBEDDER_TYPE|PORT)$/;
/** What it says to every arra of this person, or about this machine: what stays closed (private spaces, writing, a tool), and what this machine can do. */
const KEPT = /_(?:PRIVATE_SPACES|READ_ONLY|(?:EN|DIS)ABLED_TOOLS|SQLITE_EXTENSIONS|LOG_TARGET|EMBEDDERS|VERBOSE|FORCE_AVX|CPU_FLAGS|TEST_PRELOAD)$/;
/** Where data lies, and in what kind of store. */
const DATA = /^(?:DATABASE_URL|ORACLE_(?:VECTOR_(?:DB|IDENTITY)_PATH|(?:STORAGE|DB)_BACKEND))$/;
const drop = (env: Env, which: (name: string) => boolean) => { for (const name of Object.keys(env)) if (which(name)) delete env[name]; };

/** Names this arra and no other: nothing that the shell says to a server is for this one. Its embedder may be on another machine, for one. */
export function nameArra(arra: Pick<OwnArra, 'root' | 'dataDir'> & Partial<Pick<OwnArra, 'hub'>>, env: Env = process.env): void {
  drop(env, (name) => NAMES.test(name) && !KEPT.test(name));
  Object.assign(env, { ORACLE_DATA_DIR: arra.dataDir, ORACLE_REPO_ROOT: arra.root }, arra.hub ? {} : { ...NO_SIDE_LISTS, ...HALF_FLOATS }); // of a hub a server answers too
}

/** Loads SQLite too, and says on a Mac without Homebrew what that one cannot do: nothing a person has to know. */
const readSettings = () => quietly(() => import('../../../src/config.ts'));

/** A program that some `bun test` starts has the home of the person who runs it. */
export function refuseInATest({ NODE_ENV, ARRA_TEST_PRELOAD }: Env = process.env): void {
  if (NODE_ENV === 'test' && !ARRA_TEST_PRELOAD) throw new Error('NODE_ENV is "test" here, and a test must not touch your notes. Type: unset NODE_ENV');
}

/** From here on this process is this arra: its settings are read now. Were they read before, they are another one's and its index would be written: refused. */
export async function beArra(arra: OwnArra): Promise<void> {
  refuseInATest();
  nameArra(arra);
  const { DB_PATH, REPO_ROOT } = await readSettings();
  if (DB_PATH === path.join(arra.dataDir, 'oracle.db') && REPO_ROOT === arra.root) return;
  throw new Error(`This is a fault of the program: it would have opened ${DB_PATH}. Nothing was done.`);
}

/** For work that needs no arra (`arra pack ~/notes`): the settings are read, and nothing is created. (A data folder that is not there would be.) */
export async function beNobody(): Promise<void> {
  nameArra({ root: ownRoot(), dataDir: homeFolder() });
  await readSettings();
}

/**
 * For an older command, before it runs: the own arra is named when it is the one that answers here. Another arra's vectors and some other program's database
 * are not for it. All else that the shell says stays: a key, a port or an embedder is meant for `arra serve`.
 */
export function enterOwnArra(cwd = process.cwd(), env: Env = process.env): void {
  const own = ownArra(cwd, env);
  if (!own) return;
  drop(env, (name) => DATA.test(name)); // one that names the index of another arra never comes here (own-arra.ts)
  Object.assign(env, { ORACLE_DATA_DIR: own.dataDir, ORACLE_REPO_ROOT: own.root }, NO_SIDE_LISTS, HALF_FLOATS); // never a hub: own-arra.ts
}
