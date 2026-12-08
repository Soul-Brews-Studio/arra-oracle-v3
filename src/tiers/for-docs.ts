import type { Database } from 'bun:sqlite';
import { loadTiers, type SettingReader } from './store.ts';
import { resolveTier } from './resolve.ts';

/** Reads a setting through a bare sqlite connection (the indexer's own, not the server's default one). */
export function sqliteSettingReader(sqlite: Database): SettingReader {
  const stmt = (() => { try { return sqlite.query('SELECT value FROM settings WHERE key = ?'); } catch { return null; } })();
  return (key) => (stmt?.get(key) as { value: string | null } | null)?.value ?? null;
}

export interface TieredDoc { tier_hint?: string; source_file: string; type: string }

/**
 * One resolver per indexing run: the tier list is read once, then every document (and every chunk of it) is
 * resolved by pure function. `overrides` is the vault's tier-overrides.json (step 0 of the order).
 */
export function documentTierResolver(read: SettingReader, overrides: Record<string, string> = {}): (doc: TieredDoc) => string {
  const tiers = loadTiers(read);
  return (doc) => resolveTier({ frontmatterTier: doc.tier_hint, sourceFile: doc.source_file, type: doc.type }, tiers, overrides);
}
