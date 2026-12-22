/**
 * bunfig.toml preload, the first one: every test file has a data dir of its own, whatever the shell exports.
 *
 * About 50 test files empty or drop tables without naming a database. That is right as long as "no name" means the in-memory
 * database of `bun test`; with ORACLE_DB_PATH or ORACLE_DATA_DIR set in the shell it meant that path, and only
 * src/db/production-db-guard.ts stood between those tests and live data. Now the inherited names are gone before a test
 * file is loaded, for the file and for every process it starts. A test that wants a database file sets the variables itself.
 *
 * bun evaluates a preload again for each test file under --isolate, so a file cannot inherit the names of the one before it either.
 * tests/build/tests-own-database.test.ts proves it with a database that a test run must leave alone.
 */
import { tempDir } from './_support/temp-dir.ts';

delete process.env.ORACLE_DB_PATH;
process.env.ORACLE_DATA_DIR = tempDir('arra-test-data-');
