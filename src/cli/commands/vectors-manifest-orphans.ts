/**
 * `vectors manifest-orphans [--model k] [--apply]` (#3388). Two kinds of manifest row no run reads any more:
 *   - `<model>@<space>`: the key a named space used before #3383 (now `<model>#space:<space>`);
 *   - `<model>#tenant:<space>`: the key #3383 shipped. Those runs sent vectors to tenants/<id>/, so the rows claim vectors the
 *     shared store never got; the key moved to `#space:` and these rows are never read again.
 * Rows of either kind under a model key that is no longer configured are counted too ("not configured") and left alone, unless
 * `--model <that key>` names it: a removed model is the operator's call, not a default.
 * Dry run (default) prints counts per model and kind, nothing else. --apply MOVES the rows into `vector_index_manifest_orphans`
 * (the same columns plus when and why) and then removes them from the live table, in one transaction: nothing is deleted
 * for good, and a named space simply re-embeds once on its next run. The backup table is created here, not in the app schema:
 * it is an operator artifact no route reads.
 */
import type { Database } from 'bun:sqlite';
import { LEGACY_TENANT_MANIFEST_SEP } from '@/vector/manifest-key.ts';

type Db = Pick<Database, 'prepare' | 'exec' | 'transaction'>;
export const ORPHANS_TABLE = 'vector_index_manifest_orphans';
const TENANT_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/;

export interface OrphanOptions { sqlite: Db; modelKeys: string[]; apply: boolean; model?: string; log?: (line: string) => void }
export interface OrphanModelReport { key: string; legacyKey: number; oldTenantKey: number; moved?: number; configured?: false }
export interface OrphanReport { applied: boolean; models: OrphanModelReport[]; refused?: string }
type Row = { id: string; chunk_id: string; model_key: string };

/** The ids of this model's orphan rows, by kind. */
function orphanIds(sqlite: Db, key: string, allKeys: string[]): { legacy: string[]; oldTenant: string[] } {
  // A configured key that itself starts with `<key>@` (keys 'm' and 'm@v2') is a live model, not a space of 'm'.
  const isOtherModel = (k: string) => allKeys.some((o) => o !== key && (k === o || k.startsWith(`${o}@`) || k.startsWith(`${o}${LEGACY_TENANT_MANIFEST_SEP}`)));
  const legacy = (sqlite.prepare('SELECT id, chunk_id, model_key FROM vector_index_manifest WHERE model_key LIKE ?').all(`${key}@%`) as Row[])
    .filter((r) => r.model_key.startsWith(`${key}@`) && TENANT_ID.test(r.model_key.slice(key.length + 1)) && !isOtherModel(r.model_key)).map((r) => r.id);
  const oldTenant = (sqlite.prepare('SELECT id, model_key FROM vector_index_manifest WHERE model_key LIKE ?').all(`${key}${LEGACY_TENANT_MANIFEST_SEP}%`) as Row[])
    .filter((r) => r.model_key.startsWith(`${key}${LEGACY_TENANT_MANIFEST_SEP}`) && !isOtherModel(r.model_key)).map((r) => r.id);
  // Plain `<model>` rows are never touched: `index-model` writes them for every non-private space today.
  return { legacy, oldTenant };
}

function move(sqlite: Db, ids: string[], reason: string): number {
  let moved = 0;
  for (let i = 0; i < ids.length; i += 500) {
    const slice = ids.slice(i, i + 500);
    const marks = slice.map(() => '?').join(',');
    sqlite.prepare(`INSERT OR REPLACE INTO ${ORPHANS_TABLE} (id, chunk_id, source_file, model_key, content_hash, updated_at, indexed_at, moved_at, reason)
      SELECT id, chunk_id, source_file, model_key, content_hash, updated_at, indexed_at, ?, ? FROM vector_index_manifest WHERE id IN (${marks})`)
      .run(Date.now(), reason, ...slice);
    moved += (sqlite.prepare(`DELETE FROM vector_index_manifest WHERE id IN (${marks})`).run(...slice) as { changes: number }).changes;
  }
  return moved;
}

/** Model keys that are not configured but still have rows of an orphan kind (`<key>@<space>`, `<key>#tenant:<space>`). */
function unconfiguredKeys(sqlite: Db, configured: string[]): string[] {
  const rows = sqlite.prepare('SELECT DISTINCT model_key FROM vector_index_manifest WHERE model_key LIKE ? OR model_key LIKE ?').all('%@%', `%${LEGACY_TENANT_MANIFEST_SEP}%`) as Array<{ model_key: string }>;
  const out = new Set<string>();
  for (const { model_key: k } of rows) {
    if (configured.some((c) => k === c || k.startsWith(`${c}@`) || k.startsWith(`${c}#`))) continue;
    const cut = k.includes(LEGACY_TENANT_MANIFEST_SEP) ? k.indexOf(LEGACY_TENANT_MANIFEST_SEP) : k.lastIndexOf('@');
    if (cut > 0 && !k.slice(0, cut).includes('#')) out.add(k.slice(0, cut));
  }
  return [...out].sort();
}

export function runManifestOrphans(opts: OrphanOptions): OrphanReport {
  const log = opts.log ?? (() => {});
  const { sqlite } = opts;
  const removed = unconfiguredKeys(sqlite, opts.modelKeys);
  const named = opts.model !== undefined && removed.includes(opts.model) ? [opts.model] : []; // a removed model, named on purpose
  const keys = [...opts.modelKeys.filter((k) => !opts.model || k === opts.model), ...named];
  if (opts.model && keys.length === 0) { log(`no embedding model "${opts.model}" is configured`); return { applied: false, models: [], refused: 'unknown model' }; }
  const allKeys = [...opts.modelKeys, ...removed];
  if (!opts.model) {
    for (const key of removed) {
      const o = orphanIds(sqlite, key, allKeys);
      log(`${key} (not configured): ${o.legacy.length} row(s) under a "${key}@<space>" key, ${o.oldTenant.length} under a "${key}${LEGACY_TENANT_MANIFEST_SEP}<space>" key; left alone (--model ${key} names it)`);
    }
  }
  const found = keys.map((key) => ({ key, ...orphanIds(sqlite, key, allKeys) }));
  const models: OrphanModelReport[] = found.map((f) => ({ key: f.key, legacyKey: f.legacy.length, oldTenantKey: f.oldTenant.length, ...(named.includes(f.key) ? { configured: false as const } : {}) }));
  for (const m of models) log(`${m.key}: ${m.legacyKey} row(s) under a "${m.key}@<space>" key, ${m.oldTenantKey} under a "${m.key}${LEGACY_TENANT_MANIFEST_SEP}<space>" key`);
  if (!opts.apply) {
    if (models.some((m) => m.legacyKey + m.oldTenantKey > 0)) log('dry run: nothing changed. Re-run with --apply to move them to the backup table (they are not deleted).');
    return { applied: false, models };
  }
  sqlite.exec(`CREATE TABLE IF NOT EXISTS ${ORPHANS_TABLE} (id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL, source_file TEXT NOT NULL, model_key TEXT NOT NULL,
    content_hash TEXT NOT NULL, updated_at INTEGER NOT NULL, indexed_at INTEGER NOT NULL, moved_at INTEGER NOT NULL, reason TEXT NOT NULL)`);
  sqlite.transaction(() => {
    found.forEach((f, i) => { models[i].moved = move(sqlite, f.legacy, 'legacy model@space key (#3383)') + move(sqlite, f.oldTenant, 'written to tenants/<id>/ before #3388'); });
  })();
  for (const m of models) log(`${m.key}: moved ${m.moved} row(s) to ${ORPHANS_TABLE}`);
  return { applied: true, models };
}
