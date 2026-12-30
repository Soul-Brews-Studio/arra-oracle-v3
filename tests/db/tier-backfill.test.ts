/**
 * Migration 0050 adds oracle_documents.tier, 0051 backfills it from type, 0052 adds previous_tier and archived_at. The backfill must run on the way an
 * existing database is upgraded, which goes through src/storage/migration-repair.ts first: that repair treats every
 * statement starting with UPDATE as "already applied", so a plain UPDATE was skipped on a copy of the live DB
 * (2026-12-08: 524,191 rows, all learning). This test takes a database back to its pre-0050 state and upgrades it.
 */
import { afterEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as schema from '@/db/schema.ts';
import { createDatabase } from '@/db/index.ts';
import { initializeDrizzleSqlite } from '@/storage/drizzle-sqlite.ts';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

const MIGRATIONS_FOLDER = path.join(import.meta.dirname, '../../src/db/migrations');
const LAST_TIER_MIGRATION = 1796821200000; // 0052_documents_archive
const FIRST_TIER_MIGRATION = 1796820000000; // 0050_documents_tier in meta/_journal.json; 0051 follows it

function preTierDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-tier-backfill-'));
  dirs.push(dir);
  const file = path.join(dir, 'oracle.db');
  // Pre-0050 means exactly the migrations before it: migrate a copy of the folder cut at 0050, so a later migration
  // (0053+ indexes, 0055 columns...) never has to be un-done here by hand.
  const folder = path.join(dir, 'migrations');
  fs.cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
  const journalFile = path.join(folder, 'meta', '_journal.json');
  const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8')) as { entries: Array<{ when: number }> };
  journal.entries = journal.entries.filter((e) => e.when < FIRST_TIER_MIGRATION);
  fs.writeFileSync(journalFile, JSON.stringify(journal));
  const sqlite = new Database(file);
  migrate(drizzle(sqlite, { schema }), { migrationsFolder: folder });
  const rows: Array<[string, string, string]> = [
    ['p1', 'principle', 'ψ/memory/resonance/p1.md'], ['p2', 'principle', 'github.com/o/r/ψ/memory/resonance/p2.md'],
    ['p3', 'principle', 'ψ/memory/learnings/p3.md'], ['pa', 'pattern', 'ψ/memory/learnings/pa.md'],
    ['r1', 'retro', 'ψ/memory/retrospectives/r1.md'], ['l1', 'learning', 'ψ/memory/learnings/l1.md'],
    ['l2', 'learning', 'ψ/memory/resonance/l2.md'], ['l3', 'learning', 'ψ/memory/principles/l3.md'], ['l4', 'learning', 'ψ/writing/dreams/l4.md'],
    ['d1', 'distillation', 'ψ/memory/distillations/d1.md'], ['s1', 'security-corpus', 'ψ/learn/security-corpus/s1.md'],
    ['x1', 'learning', 'xψ/memory/resonance/x1.md'], ['i1', 'learning', 'ψ/inbox/i1.md'],
  ];
  for (const [id, type, file] of rows) {
    sqlite.run(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES (?, ?, ?, '[]', 1, 1, 1)`, [id, type, file]);
  }
  return sqlite;
}

test('upgrading an existing database adds tier and backfills it from type, once', () => {
  const sqlite = preTierDb();
  expect((sqlite.query("SELECT COUNT(*) n FROM pragma_table_info('oracle_documents') WHERE name = 'tier'").get() as { n: number }).n).toBe(0);

  initializeDrizzleSqlite(drizzle(sqlite, { schema }), sqlite);

  const tiers = Object.fromEntries((sqlite.query('SELECT id, tier FROM oracle_documents').all() as Array<{ id: string; tier: string }>).map((r) => [r.id, r.tier]));
  expect(tiers).toEqual({
    p1: 'resonance', p2: 'resonance',          // type principle under the resonance folder: the folder rule first
    p3: 'principle',                           // type principle anywhere else
    pa: 'learning', l1: 'learning', d1: 'learning', s1: 'learning', i1: 'learning',   // pattern is learning; inbox is off by default
    r1: 'retro',
    l2: 'resonance', l3: 'principle', l4: 'dream',   // folder rules, whatever the type
    x1: 'learning',                            // the folder must start at a path segment
  });
  expect(sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_documents_tier'").get()).toBeTruthy();

  // a second start changes nothing, even after a user moved a note
  sqlite.run("UPDATE oracle_documents SET tier = 'dream' WHERE id = 'p1'");
  initializeDrizzleSqlite(drizzle(sqlite, { schema }), sqlite);
  expect((sqlite.query("SELECT tier FROM oracle_documents WHERE id = 'p1'").get() as { tier: string }).tier).toBe('dream');
});

test('a fresh database has the column with default learning and a NOT NULL constraint', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-tier-fresh-'));
  dirs.push(dir);
  const conn = createDatabase(path.join(dir, 'oracle.db'));
  try {
    const col = conn.sqlite.query("SELECT \"notnull\" AS nn, dflt_value AS d FROM pragma_table_info('oracle_documents') WHERE name = 'tier'").get() as { nn: number; d: string };
    expect(col).toEqual({ nn: 1, d: "'learning'" });
    conn.sqlite.run(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('x', 'principle', 'x.md', '[]', 1, 1, 1)`);
    expect((conn.sqlite.query("SELECT tier FROM oracle_documents WHERE id = 'x'").get() as { tier: string }).tier).toBe('learning');
  } finally { conn.storage.close(); }
});

test('a database that already has the column (db:push) but no migration record is adopted, and still backfilled', () => {
  const sqlite = preTierDb();
  sqlite.run("ALTER TABLE oracle_documents ADD COLUMN tier text DEFAULT 'learning' NOT NULL");
  sqlite.run('CREATE INDEX idx_documents_tier ON oracle_documents(tier)');

  initializeDrizzleSqlite(drizzle(sqlite, { schema }), sqlite);

  expect((sqlite.query("SELECT tier FROM oracle_documents WHERE id = 'p1'").get() as { tier: string }).tier).toBe('resonance');
  expect((sqlite.query('SELECT COUNT(*) n FROM __drizzle_migrations WHERE created_at BETWEEN ? AND ?').get(FIRST_TIER_MIGRATION, LAST_TIER_MIGRATION) as { n: number }).n).toBe(3); // 0050, 0051, 0052
});
