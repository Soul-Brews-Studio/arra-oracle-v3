import type { Database } from 'bun:sqlite';
import { documentTierResolver, sqliteSettingReader } from './for-docs.ts';
import { loadTiers } from './store.ts';

/** oracle_learn's `tier` argument: rejected when it names no tier, else the tier the new row gets (folder rules and type otherwise). */
export function learnTier(sqlite: Database, requested: unknown, sourceFile: string, type = 'learning'):
  { ok: true; tier: string } | { ok: false; error: string } {
  const read = sqliteSettingReader(sqlite);
  if (requested !== undefined && requested !== null && requested !== '') {
    const keys = loadTiers(read).map((t) => t.key);
    if (typeof requested !== 'string' || !keys.includes(requested)) {
      return { ok: false, error: `unknown tier ${JSON.stringify(requested)}; known tiers: ${keys.join(', ')}` };
    }
  }
  const hint = typeof requested === 'string' && requested ? requested : undefined;
  return { ok: true, tier: documentTierResolver(read)({ tier_hint: hint, source_file: sourceFile, type }) };
}
