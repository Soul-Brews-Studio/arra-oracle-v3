/**
 * The indexer writes `tier` on every row (src/indexer/storage.ts) from, in order: ψ/memory/tier-overrides.json,
 * the note's `tier:` frontmatter, a tier's folder rule, the old type, learning. This runs the real OracleIndexer
 * over a temp vault, so it goes red if any step stops reaching the row.
 */
import { afterEach, expect, test } from 'bun:test';
import Database from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OracleIndexer } from '@/indexer/index.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import type { IndexerConfig } from '@/types.ts';

const saved = { data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const dirs: string[] = [];
afterEach(() => {
  if (saved.data === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.data;
  if (saved.db === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = saved.db;
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function vault(files: Record<string, string>) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-tier-index-'));
  dirs.push(tmp);
  const dataDir = path.join(tmp, 'data');
  const repoRoot = path.join(tmp, 'repo');
  fs.mkdirSync(dataDir, { recursive: true });
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repoRoot, rel)), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, rel), text);
  }
  const dbPath = path.join(dataDir, 'oracle.db');
  process.env.ORACLE_DATA_DIR = dataDir;
  process.env.ORACLE_DB_PATH = dbPath;
  const config: IndexerConfig = {
    repoRoot, dbPath, chromaPath: path.join(dataDir, 'chroma'),
    sourcePaths: { resonance: 'ψ/memory/resonance', learnings: 'ψ/memory/learnings', retrospectives: 'ψ/memory/retrospectives', distillations: 'ψ/memory/distillations', learn: 'ψ/learn' },
  };
  return { repoRoot, dbPath, config };
}

async function index(config: IndexerConfig, setting?: string) {
  const indexer = new OracleIndexer(config);
  try {
    if (setting) new Database(config.dbPath).run("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('memory.tiers', ?, 1)", [setting]);
    await indexer.index();
  } finally { await indexer.close(); }
}

function tiers(dbPath: string): Record<string, string> {
  const db = new Database(dbPath, { readonly: true });
  try {
    const rows = db.query('SELECT source_file, tier FROM oracle_documents').all() as Array<{ source_file: string; tier: string }>;
    return Object.fromEntries(rows.map((r) => [r.source_file, r.tier]));
  } finally { db.close(); }
}

const note = (extra = '') => `---\ntitle: T\n${extra}---\n\n# T\n\nsome searchable body text`;

test('each step of the resolution order reaches the row, and the type map backfills what nothing else names', async () => {
  const v = vault({
    'ψ/memory/learnings/plain.md': note(),
    'ψ/memory/learnings/fm.md': note('tier: retro\n'),
    'ψ/memory/learnings/unknown.md': note('tier: nowhere\n'),
    'ψ/memory/learnings/overridden.md': note('tier: retro\n'),
    'ψ/memory/learnings/typed.md': note('type: retro\n'),
    'ψ/memory/learnings/named-off.md': note('tier: bible\n'),
    'ψ/memory/learnings/inbox-like.md': note(),
    'ψ/memory/learnings/glow/night.md': note(),
    'ψ/memory/resonance/p.md': '# Principle\n\n### 1. Nothing is Deleted\nAppend only\n',
    'ψ/memory/tier-overrides.json': JSON.stringify({ 'ψ/memory/learnings/overridden.md': 'archive' }),
  });
  // the shipped dream rule points at ψ/writing/dreams, which no collector walks: aim a rule at a collected folder
  const list = defaultTiers().map((t) => (t.key === 'dream' ? { ...t, from: ['ψ/memory/learnings/glow/**'] } : t.key === 'inbox' ? { ...t, from: ['ψ/memory/learnings/inbox-like.md'] } : t));
  await index(v.config, JSON.stringify(list));
  const t = tiers(v.dbPath);
  expect(t['ψ/memory/learnings/plain.md']).toBe('learning');
  expect(t['ψ/memory/learnings/fm.md']).toBe('retro');                // frontmatter
  expect(t['ψ/memory/learnings/unknown.md']).toBe('learning');       // unknown key falls back, one warning
  expect(t['ψ/memory/learnings/overridden.md']).toBe('archive');     // override beats the frontmatter
  expect(t['ψ/memory/learnings/typed.md']).toBe('retro');            // old type
  expect(t['ψ/memory/learnings/named-off.md']).toBe('bible');         // names an OFF tier: lands there
  expect(t['ψ/memory/learnings/inbox-like.md']).toBe('learning');     // folder rule of an off tier does not fill it
  expect(t['ψ/memory/learnings/glow/night.md']).toBe('dream');       // folder rule of the dream tier
  expect(Object.entries(t).find(([f]) => f.includes('resonance/p.md'))?.[1]).toBe('resonance'); // folder rule, and type principle
});

test('a reindex keeps a moved note where the file says, and follows an edited tier list', async () => {
  const v = vault({ 'ψ/memory/learnings/a.md': note('tier: retro\n') });
  await index(v.config);
  await index(v.config);
  expect(tiers(v.dbPath)['ψ/memory/learnings/a.md']).toBe('retro');

  const list = JSON.stringify([
    { key: 'learning', label: 'Learning', color: '#1', order: 0, enabled: true, search: 'normal', fade: 'normal', from: ['ψ/memory/learnings/**'] },
    { key: 'archive', label: 'Archive', color: '#2', order: 1, enabled: true, search: 'hidden', fade: 'none', from: [], locked: true },
  ]);
  fs.writeFileSync(path.join(v.repoRoot, 'ψ/memory/learnings/a.md'), note('tier: retro\n'));
  await index(v.config, list);
  expect(tiers(v.dbPath)['ψ/memory/learnings/a.md']).toBe('learning'); // the list no longer has retro: the note's key is unknown
});
