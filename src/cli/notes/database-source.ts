/** Where the path of the database a `notes` command works on came from (#3456), in the order src/config.ts asks. */
export function databaseSource(dataDirFlag: string | undefined, env = process.env): string {
  if (dataDirFlag) return '--data-dir';
  const set = ['ORACLE_DB_PATH', 'DATABASE_URL', 'ORACLE_DATA_DIR'].find((name) => env[name]?.trim());
  return set ?? 'the default data dir';
}
