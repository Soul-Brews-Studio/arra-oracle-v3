/**
 * bunfig.toml preload, the first one: every test file has a data dir of its own, whatever the shell exports.
 *
 * About 50 test files empty or drop tables without naming a database. That is right as long as "no name" means the in-memory
 * database of `bun test`; with a database path in the shell it meant that one, and only src/db/production-db-guard.ts stood
 * between those tests and live data. The names are emptied and not deleted: a `.env` file in the checkout fills in what is missing.
 * bun evaluates a preload again for each test file under --isolate, so a file does not inherit from the one before it either.
 *
 * Bun.spawn without `env` gives the child the ORIGINAL environment of the shell, not this one: a test that starts something
 * which opens a database must pass `env`. tests/build/tests-own-database.test.ts proves both and checks the callers.
 */
import { tempDir } from './_support/temp-dir.ts';

process.env.ORACLE_DB_PATH = '';
process.env.DATABASE_URL = '';
process.env.ORACLE_VECTOR_DB_PATH = '';
process.env.NODE_ENV = 'test'; // `db` is in memory only under test
process.env.ORACLE_DATA_DIR = tempDir('arra-test-data-');
