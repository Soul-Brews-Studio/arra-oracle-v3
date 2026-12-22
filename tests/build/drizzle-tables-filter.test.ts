// drizzle-kit ignores a table that is not in tablesFilter, so its changes never reach a migration (#3457).
import { expect, test } from 'bun:test';
import { getTableName, isTable } from 'drizzle-orm';
import os from 'node:os';
import path from 'node:path';
import config from '../../drizzle.config.ts';
import { resolveDataDir } from '@/config/data-dir.ts';

const VIRTUAL = ['oracle_fts'];

test('tablesFilter lists every table of src/db, and nothing else', async () => {
  const names = new Set<string>();
  for await (const file of new Bun.Glob('src/db/*schema.ts').scan('.')) {
    for (const value of Object.values(await import(path.resolve(file)))) if (isTable(value)) names.add(getTableName(value));
  }
  for (const name of VIRTUAL) names.delete(name);
  expect([...(config.tablesFilter as string[])].sort()).toEqual([...names].sort());
});

test('drizzle-kit opens the database the server opens', () => {
  const server = process.env.ORACLE_DB_PATH?.trim() || path.join(resolveDataDir({ env: process.env, home: os.homedir() }).dir, 'oracle.db');
  expect((config as { dbCredentials: { url: string } }).dbCredentials.url).toBe(server);
});
