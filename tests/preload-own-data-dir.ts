/**
 * bunfig.toml preload, the first one: every test file has a data dir, notes folder and HOME of its own, whatever the shell exports.
 *
 * About 50 test files empty or drop tables without naming a database, and tests write notes where ORACLE_REPO_ROOT or the data
 * dir points. The names of databases, servers and tokens are emptied and not deleted: a `.env` file fills in what is missing.
 * bun evaluates a preload again for each test file under --isolate, so a file does not inherit from the one before it either.
 *
 * What tests/build/tests-own-database.test.ts and tests-own-notes.test.ts prove: the database, the notes folder, process.env.HOME
 * and the server and token names of the shell are not seen by a test file, nor by a child that is given `env`; no `Bun.spawn` in
 * tests/ or src/ that names bun in its command goes without `env`. What they do NOT cover: a child without `env`, or a `new Worker`, gets the ORIGINAL
 * environment of the shell, and `os.homedir()` of a test process keeps answering the home it was started with.
 */
import { tempDir } from './_support/temp-dir.ts';

const WHERE = /^(ORACLE|ARRA|NEO_ARRA)_([A-Z0-9_]*_)?(URL|API|TOKEN|TOKENS|KEY|KEYS|DIR|DIRS|PATH|ROOT|HOME|HOST|PORT|SERVER)$/;
const ALSO = new Set(['OLLAMA_BASE_URL', 'OLLAMA_HOST', 'OLLAMA_TOKEN', 'QDRANT_URL', 'VECTOR_URL', 'GITHUB_TOKEN', 'GHQ_ROOT', 'MAW_PLUGINS_DIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME']);
/** Asked for by name to run against something outside: the live contract test, the OpenThai model folder (read only). */
const ASKED_FOR = new Set(['ORACLE_CONTRACT_BASE_URL', 'ORACLE_OPENTHAI_DIR']);
for (const name of Object.keys(process.env)) if ((WHERE.test(name) || ALSO.has(name)) && !ASKED_FOR.has(name)) process.env[name] = '';
// these are emptied also when the shell has none
for (const name of ['ORACLE_DB_PATH', 'DATABASE_URL', 'ORACLE_VECTOR_DB_PATH', 'ORACLE_VECTOR_IDENTITY_PATH', 'ORACLE_HTTP_URL', 'ORACLE_API', 'NEO_ARRA_API']) process.env[name] = '';

process.env.ARRA_TEST_PRELOAD = '1'; // children inherit it (src/config/test-preload-guard.ts)
process.env.NODE_ENV = 'test'; // `db` is in memory only under test
process.env.HOME = tempDir('arra-test-home-');
if (process.env.USERPROFILE) process.env.USERPROFILE = process.env.HOME;
process.env.ORACLE_DATA_DIR = tempDir('arra-test-data-');
process.env.ORACLE_REPO_ROOT = process.env.ORACLE_DATA_DIR;
// src/config/test-preload-guard.ts refuses a test run that does not carry this mark
(globalThis as unknown as Record<symbol, boolean>)[Symbol.for('arra.tests.preload')] = true;

// A test's own server listens on 127.0.0.1 unless it names a host. Without a host it listens on all addresses, and the system then
// also hands out a port that another program holds on 127.0.0.1: that program answers the test. Seen 23 times in 33,000 servers on
// a Mac with 13 such programs, 0 times with the host (#3481).
const serve = Bun.serve as typeof Bun.serve & { ownHost?: true };
if (!serve.ownHost) {
  Bun.serve = Object.assign(((options: Record<string, unknown>) => serve((options.hostname || options.unix ? options : { ...options, hostname: '127.0.0.1' }) as never)) as typeof Bun.serve, { ownHost: true });
}
