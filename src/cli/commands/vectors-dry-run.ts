/**
 * A purge-private dry run must write nothing into the data dir (#3383). Connecting a local store creates it when it
 * is missing (an empty vectors.db, a lancedb dir) and records the embedder identity next to it. So a dry run skips a
 * local model whose store does not exist yet (it cannot hold private vectors) and records identities in a temp file.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type Preset = { adapter?: string; dataPath?: string };
const LOCAL = new Set(['lancedb', 'sqlite-vec']);

/** Where a local preset's store lives, as the factory resolves it; null for a remote adapter. */
export function localStorePath(preset: Preset, defaults: { sqliteVec: string; lancedb: string }, env = process.env): string | null {
  const adapter = preset.adapter || 'lancedb';
  if (!LOCAL.has(adapter)) return null;
  return preset.dataPath?.trim() || env.ORACLE_VECTOR_DB_PATH?.trim() || (adapter === 'sqlite-vec' ? defaults.sqliteVec : defaults.lancedb);
}

/** The models a dry run may open, and the keys it skips because their local store does not exist. */
export function dryRunModels<T extends Preset>(models: Record<string, T>, defaults: { sqliteVec: string; lancedb: string }, env = process.env) {
  const kept: Record<string, T> = {};
  const skipped: string[] = [];
  for (const [key, preset] of Object.entries(models)) {
    const where = localStorePath(preset, defaults, env);
    if (where !== null && !fs.existsSync(where)) skipped.push(key); else kept[key] = preset;
  }
  return { kept, skipped };
}

/** Send identity writes of this process to a temp file, never next to the store. */
export function isolateIdentityWrites(env = process.env): void {
  env.ORACLE_VECTOR_IDENTITY_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'arra-purge-dry-')), 'identity.json');
}
