// Import this FIRST in a test that empties or drops tables: the file then works on a database file of its own, by name.
//   import '@tests/_support/own-database.ts';
import { join } from 'node:path';
import { tempDir } from './temp-dir.ts';

process.env.ORACLE_DATA_DIR = tempDir('arra-own-database-');
process.env.ORACLE_DB_PATH = join(process.env.ORACLE_DATA_DIR, 'oracle.db');
