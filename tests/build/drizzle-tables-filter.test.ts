// drizzle-kit ignores a table that is not in tablesFilter, so its changes never reach a migration (#3457).
import { expect, test } from 'bun:test';
import { getTableName, isTable } from 'drizzle-orm';
import path from 'node:path';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { tempDir } from '@tests/_support/temp-dir.ts';
import * as drizzleSchema from '@/db/drizzle-schema.ts';

process.env.ORACLE_DB_PATH = path.join(tempDir('drizzle-config-'), 'scratch.db'); // the config refuses to load without a scratch file
const { default: config } = await import('../../drizzle.config.ts');
const VIRTUAL = ['oracle_fts'];

test('tablesFilter lists every table of src/db, and nothing else', async () => {
  const names = new Set<string>();
  for await (const file of new Bun.Glob('src/db/*schema.ts').scan('.')) {
    for (const value of Object.values(await import(path.resolve(file)))) if (isTable(value)) names.add(getTableName(value));
  }
  for (const name of VIRTUAL) names.delete(name);
  expect([...(config.tablesFilter as string[])].sort()).toEqual([...names].sort());
});

// A name in tablesFilter that the config's schema file does not export makes `drizzle-kit push` propose DROP TABLE for it.
test('the schema file drizzle-kit reads exports exactly the tables of tablesFilter', () => {
  expect(config.schema).toBe('./src/db/drizzle-schema.ts');
  const exported = Object.values(drizzleSchema).filter((value) => isTable(value)).map((table) => getTableName(table));
  expect(exported.sort()).toEqual([...(config.tablesFilter as string[])].sort());
});

/** Tables the migrations make that no schema file describes. Each needs its reason here. */
const NOT_MANAGED: Record<string, string> = {
  // Made by core's old migrations; a plugin owns the table now (docs/RETIRED.md, src/plugins/plugin-db.ts). Never drop them here.
  forum_threads: 'the forum plugin', forum_messages: 'the forum plugin',
  fleet_messages: 'arra-fleet-log', fleet_ingest_cursor: 'arra-fleet-log',
  schedule: 'the schedule plugin',
  oracle_findings: 'the oracle-dig plugin', oracle_finding_evidence: 'the oracle-dig plugin',
  // The full-text index and the tables SQLite keeps for it. Drizzle cannot describe a virtual table.
  oracle_fts: 'FTS5', oracle_fts_config: 'FTS5', oracle_fts_content: 'FTS5', oracle_fts_data: 'FTS5', oracle_fts_docsize: 'FTS5', oracle_fts_idx: 'FTS5',
};

test('every table the migrations make is in the exported schema or on the list above', () => {
  const sqlite = new Database(path.join(tempDir('drizzle-replay-'), 'replay.db'));
  migrate(drizzle(sqlite), { migrationsFolder: path.resolve('src/db/migrations') });
  const made = (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '__drizzle_migrations' ORDER BY name").all() as Array<{ name: string }>).map((row) => row.name);
  sqlite.close();
  const managed = config.tablesFilter as string[];
  expect(made.filter((name) => !managed.includes(name) && !(name in NOT_MANAGED))).toEqual([]);
  expect(managed.filter((name) => !made.includes(name))).toEqual([]);
  expect(Object.keys(NOT_MANAGED).filter((name) => !made.includes(name) || managed.includes(name))).toEqual([]);
});
