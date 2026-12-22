// Import FIRST: the test file gets a data dir and notes folder of its own before src/config.ts reads them, also outside the test box.
import { tempDir } from './temp-dir.ts';

process.env.ORACLE_DATA_DIR = tempDir('vector-data-');
process.env.ORACLE_REPO_ROOT = process.env.ORACLE_DATA_DIR;
delete process.env.ORACLE_DB_PATH;
delete process.env.DATABASE_URL;
delete process.env.ORACLE_VECTOR_DB_PATH;
