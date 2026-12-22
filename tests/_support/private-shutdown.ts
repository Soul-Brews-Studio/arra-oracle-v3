// The end of the process while a job is under way (#3436): the stores close, then the database, as src/server.ts does it.
import { expect } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, ENV, root } from '@tests/_support/private-live-kit.ts';
import { shutDownLanceStores } from '@/vector/lance-store.ts';

export async function endProcess(): Promise<void> {
  await shutDownLanceStores();
  dbMod.closeDb();
  process.env.ORACLE_DB_PATH = path.join(root, 'opened-again.db'); // whoever opens the database now makes this file
}

/** Nothing opened the database again, and nothing was written to the list. */
export function expectDatabaseUntouched(id: string): void {
  expect(fs.existsSync(path.join(root, 'opened-again.db'))).toBe(false);
  const db = new Database(ENV.ORACLE_DB_PATH!, { readonly: true });
  expect(db.query('SELECT doc_id AS id, tries FROM private_vector_todo').all()).toEqual([{ id, tries: 0 }]);
  db.close();
}
