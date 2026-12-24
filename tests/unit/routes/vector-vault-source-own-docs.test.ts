/** The vault source is not a space: a run for one space keeps only the docs whose row it owns, and never stamps another's (#3388). */
import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { loadVaultVectorDocuments } from '@/routes/vector/indexer-source.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-vault-own-docs-'));
const dbPath = path.join(root, 'oracle.db');
const dir = path.join(root, 'ψ', 'memory', 'learnings');
fs.mkdirSync(dir, { recursive: true });
for (const name of ['mine', 'theirs', 'fresh']) fs.writeFileSync(path.join(dir, `2026-01-01_${name}.md`), `# ${name}\n\n${name} body text for the vault`);
afterAll(() => fs.rmSync(root, { recursive: true }));

const probe = () => loadVaultVectorDocuments(root, dbPath);
const ids = () => probe().docs.map((d) => d.id);
const pick = (suffix: string) => (probe().docs.find((d) => d.id.includes(suffix))?.id) as string;

test('a named run keeps its own docs only; the default run keeps its own and unindexed ones, never another space\'s', () => {
  const all = probe().docs.map((d) => d.id);
  const mine = all.find((id) => id.includes('mine')); const theirs = all.find((id) => id.includes('theirs'));
  expect(mine && theirs).toBeTruthy();
  const db = new Database(dbPath);
  db.exec('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL)');
  db.prepare('INSERT INTO oracle_documents VALUES (?, ?)').run(mine!, 'acme');
  db.prepare('INSERT INTO oracle_documents VALUES (?, ?)').run(theirs!, 'default');
  db.close();

  const named = runWithTenant('acme', ids);
  expect(named).toEqual([mine!]);
  expect(runWithTenant('acme', () => probe().docs.every((d) => d.metadata.tenant_id === 'acme'))).toBe(true);

  const def = ids();
  expect(def).toContain(theirs!);
  expect(def).toContain(pick('fresh'));
  expect(def).not.toContain(mine!);
});
