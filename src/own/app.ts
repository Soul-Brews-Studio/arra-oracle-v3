/**
 * An arra of your own answers inside the process that asks: the server's app with its whole chain of checks, and no port, no process that has
 * to be started, nothing left running. The MCP process of an agent opens the same files.
 */
import path from 'node:path';
import type { Database } from 'bun:sqlite';
import { askThisMachineDirectly } from '@/arra/loopback-base.ts';
import { faultWords } from './trouble.ts';

type Handle = (request: Request) => Response | Promise<Response>;
let opened: Promise<Handle> | undefined;

const SAYS = ['log', 'info', 'warn', 'error'] as const;
let loud: Partial<Pick<Console, (typeof SAYS)[number]>> = {}, depth = 0;

/** What the server's parts say while they work is for a server's log, not for the person who asked. `ARRA_VERBOSE=1` shows it. */
export async function quietly<T>(work: () => T | Promise<T>): Promise<T> {
  if (process.env.ARRA_VERBOSE === '1') return work();
  if (depth++ === 0) { // as they are now: an agent's process has turned them away from its output
    loud = Object.fromEntries(SAYS.map((name) => [name, console[name]]));
    for (const name of SAYS) console[name] = () => {};
  }
  try {
    const result = await work();
    await new Promise((done) => setImmediate(done)); // the line about a request is written after its answer
    return result;
  } finally { if (--depth === 0) Object.assign(console, loud); }
}

/**
 * Opens the index. At the very first moment, and after an update, every command that comes wants to build its tables. One can; the others find them half
 * built, and a moment later whole.
 * And at the end of a start-over the file gives its name to the new one: whoever opened it just before that is told so (MOVED), and opens the new one.
 */
const NOT_YET = /already exists|duplicate column|SQLITE_BUSY|is locked/, MOVED = /SQLITE_(?:READONLY_DBMOVED|IOERR_VNODE)/;
export async function openIndex(): Promise<Database> {
  const { sqlite, closeDb } = await import('../db/index.ts');
  for (const end = performance.now() + 10_000; ;) {
    try {
      sqlite.query('SELECT 1').get();
      return sqlite;
    } catch (error) {
      const said = faultWords(error), moved = MOVED.test(said);
      if (!(moved || NOT_YET.test(said)) || performance.now() > end) throw error;
      if (moved) closeDb();
      await Bun.sleep(50);
    }
  }
}

/**
 * Which spaces are private is said in the shell only. Where that is missing and this index holds something of another space, nothing is opened, read or
 * shown. Where it holds the person's own notes only, there is nothing to close: what may be somebody else's in his folders is not read (walk.ts).
 * A server writes down at its start which list it was given. An own arra has no server, so that is done here: without it the first note an agent keeps in a
 * space of its own would close the whole arra.
 */
export const guard = (): Promise<void> => quietly(async () => {
  process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS = '0'; // by the clock is for a server: here each question is a process (keep-small.ts)
  const sqlite = await openIndex();
  const [{ REPO_ROOT }, { getSetting }, { assertPrivateListSet, assertPrivateSpacesKnown, rememberPrivateSpaces }, { hasOtherSpaces, listDiffers }, { privateSpaces }]
    = await Promise.all([
    import('../config.ts'), import('../db/index.ts'), import('../vault/private-setting.ts'), import('./other-spaces.ts'), import('../middleware/private-spaces.ts')]);
  assertPrivateSpacesKnown(path.join(REPO_ROOT, 'ψ'));
  if (hasOtherSpaces(sqlite)) assertPrivateListSet(sqlite);
  if (listDiffers(getSetting('private_spaces_seen'), privateSpaces().size, () => assertPrivateListSet(sqlite))) rememberPrivateSpaces(sqlite);
});

/** Who may ask a server, and in which space. An own arra has one person and is asked in its own process: a key could only shut them out. */
const DOORS = /^(?:ORACLE|ARRA)_.*(?:TOKEN|TENANT|API_KEY|SECRET)/;

async function open(): Promise<Handle> {
  for (const name of Object.keys(process.env)) if (DOORS.test(name)) delete process.env[name];
  process.env.ORACLE_EMBED_ATTEMPTS ??= '1'; // an embedder on this machine that does not answer at once is not there: a question does not wait for it
  await guard();
  askThisMachineDirectly(); // before a plugin is loaded, as every process that runs them
  const [{ createApp }, { wrapFetchChain }, { loadUnifiedPlugins }] = await Promise.all([
    import('../server.ts'), import('../middleware/chain.ts'), import('../plugins/unified-loader.ts')]);
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [], warn: () => {} }) });
  return wrapFetchChain((request: Request) => app.fetch(request));
}

export const askOwnArra = (route: string, init?: RequestInit): Promise<Response> => quietly(async () => {
  const handle = await (opened ??= open());
  return handle(new Request(`http://127.0.0.1${route.replace(/^\/api\/(?!v1\/)/, '/api/v1/')}`, init));
});
