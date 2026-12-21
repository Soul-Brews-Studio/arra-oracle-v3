/** The Huginn sweep's "already indexed" check looks at the default space only: another space's note never hides a default one (#3374). */
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'huginn-default-only-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { sweepHuginn } = await import('@/huginn/sweep.ts');
afterAll(() => { dbMod.closeDb(); fs.rmSync(root, { recursive: true, force: true }); });

test('a relic note on the same path does not count as indexed for the default space', async () => {
  const repoRoot = path.join(root, 'repo');
  const dir = path.join(repoRoot, 'ψ', 'memory', 'learnings');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, '2026-12-22_sweep-note.md');
  fs.writeFileSync(file, '---\ntitle: Sweep note\n---\n\n# Sweep note\n\nbody of the note\n');
  const sourceFile = path.relative(repoRoot, file);
  const now = Date.now();
  dbMod.sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES ('relic', 'relic', 'active', ?, ?)").run(now, now);
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id: 'relic-same-path', tenantId: 'relic', type: 'learning', sourceFile, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'test',
  }).run();
  const summary = await sweepHuginn({ sessionDirs: [], repoRoot, statePath: path.join(root, 'state.json'), now: now + 1000, lookbackHours: 1 });
  expect(summary.markdownAlreadyIndexed).toBe(0);
  expect(summary.markdownIndexed).toBe(1);
});
