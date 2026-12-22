// #3383: privateSpaces() is lowercased, so a private space stored as 'Relic' (the header spelled it that way)
// must still be hidden from an all-spaces read by file: owners are folded before the comparison.
import { afterEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { fileOwnedElsewhere } from '@/tools/read-owner.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('a file owned only by private "Relic" is refused under all-spaces', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'Relic';
  const db = new Database(':memory:');
  db.exec("CREATE TABLE oracle_documents (id TEXT, tenant_id TEXT, source_file TEXT); INSERT INTO oracle_documents VALUES ('r1','Relic','ψ/x.md')");
  expect(fileOwnedElsewhere(db, 'ψ/x.md', undefined)).toBe(true);
});
