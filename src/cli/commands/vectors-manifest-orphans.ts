/**
 * `vectors manifest-orphans [--model k] [--apply]` (#3388). Two kinds of manifest row no run reads any more:
 *   - `<model>@<space>`: the key a named space used before #3383 (now `<model>#space:<space>`);
 *   - `<model>#tenant:<space>`: the key #3383 shipped. Those runs sent vectors to tenants/<id>/, so the rows claim vectors the
 *     shared store never got; the key moved to `#space:` and these rows are never read again.
 * Rows of either kind under a model key that is no longer configured are counted too ("not configured") and left alone, unless
 * `--model <that key>` names it: a removed model is the operator's call, not a default.
 * A key `<a>@<b>` is a space's old row only when `<b>` is a space this database knows (a `tenants` row, or the tenant_id of a
 * document). Otherwise it is the whole key of a removed model that has an `@` in its name (`embed@v2`): a third kind, "own key",
 * reported apart under that full key and moved only when `--model <full key>` names it.
 * Dry run (default) prints counts per model and kind, nothing else. --apply MOVES the rows into `vector_index_manifest_orphans`
 * (the same columns plus when and why) and then removes them from the live table, in one transaction: nothing is deleted
 * for good, and a named space simply re-embeds once on its next run. The backup table is created here, not in the app schema:
 * it is an operator artifact no route reads.
 */
import type { Database } from 'bun:sqlite';
import { LEGACY_TENANT_MANIFEST_SEP, TENANT_MANIFEST_SEP } from '@/vector/manifest-key.ts';

type Db = Pick<Database, 'prepare' | 'exec' | 'transaction'>;
export const ORPHANS_TABLE = 'vector_index_manifest_orphans';
const TENANT_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/;

export interface OrphanOptions { sqlite: Db; modelKeys: string[]; apply: boolean; model?: string; log?: (line: string) => void }
export interface OrphanModelReport { key: string; legacyKey: number; oldTenantKey: number; /** rows under a removed model's own key that holds an `@` */ ownKey?: number; moved?: number; configured?: false }
export interface OrphanReport { applied: boolean; models: OrphanModelReport[]; refused?: string }
type Row = { id: string; chunk_id: string; model_key: string };

/** Every space id this database knows, lowercased. A table that is not there adds none. */
function knownSpaces(sqlite: Db): Set<string> {
  const out = new Set<string>();
  for (const sql of ['SELECT id FROM tenants', 'SELECT DISTINCT tenant_id AS id FROM oracle_documents']) {
    try { for (const row of sqlite.prepare(sql).all() as Array<{ id: string | null }>) if (row.id) out.add(row.id.toLowerCase()); } catch { /* no such table */ }
  }
  return out;
}
const spaceAfterAt = (k: string, spaces: Set<string>) => spaces.has(k.slice(k.lastIndexOf('@') + 1).toLowerCase());

/** The ids of this model's orphan rows, by kind. `own`: the rows of a removed model whose key is `key` itself and holds an `@`. */
function orphanIds(sqlite: Db, key: string, allKeys: string[], spaces: Set<string>, removedOwn: boolean): { legacy: string[]; oldTenant: string[]; own: string[] } {
  // A configured key that itself starts with `<key>@` (keys 'm' and 'm@v2') is a live model, not a space of 'm'.
  const isOtherModel = (k: string) => allKeys.some((o) => o !== key && (k === o || k.startsWith(`${o}@`) || k.startsWith(`${o}${LEGACY_TENANT_MANIFEST_SEP}`)));
  const legacy = (sqlite.prepare('SELECT id, chunk_id, model_key FROM vector_index_manifest WHERE model_key LIKE ?').all(`${key}@%`) as Row[])
    .filter((r) => r.model_key.startsWith(`${key}@`) && TENANT_ID.test(r.model_key.slice(key.length + 1)) && spaces.has(r.model_key.slice(key.length + 1).toLowerCase()) && !isOtherModel(r.model_key)).map((r) => r.id);
  const oldTenant = (sqlite.prepare('SELECT id, model_key FROM vector_index_manifest WHERE model_key LIKE ?').all(`${key}${LEGACY_TENANT_MANIFEST_SEP}%`) as Row[])
    .filter((r) => r.model_key.startsWith(`${key}${LEGACY_TENANT_MANIFEST_SEP}`) && !isOtherModel(r.model_key)).map((r) => r.id);
  // Plain `<model>` rows are never touched: `index-model` writes them for every non-private space today.
  const own = removedOwn ? (sqlite.prepare('SELECT id FROM vector_index_manifest WHERE model_key = ?').all(key) as Row[]).map((r) => r.id) : [];
  return { legacy, oldTenant, own };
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
function unconfiguredKeys(sqlite: Db, configured: string[], spaces: Set<string>): { keys: string[]; own: Set<string> } {
  const rows = sqlite.prepare('SELECT DISTINCT model_key FROM vector_index_manifest WHERE model_key LIKE ? OR model_key LIKE ?').all('%@%', `%${LEGACY_TENANT_MANIFEST_SEP}%`) as Array<{ model_key: string }>;
  const out = new Set<string>();
  const own = new Set<string>(); // removed models whose own key holds an `@` that names no space
  for (const { model_key: k } of rows) {
    if (configured.includes(k) || k.includes(TENANT_MANIFEST_SEP)) continue;
    const old = k.includes(LEGACY_TENANT_MANIFEST_SEP);
    if (!old && !spaceAfterAt(k, spaces)) { own.add(k); out.add(k); continue; } // not `<model>@<space>`: the key is a model's own
    if (configured.some((c) => k.startsWith(`${c}@`) || k.startsWith(`${c}#`))) continue;
    const cut = old ? k.indexOf(LEGACY_TENANT_MANIFEST_SEP) : k.lastIndexOf('@');
    if (cut > 0 && !k.slice(0, cut).includes('#')) out.add(k.slice(0, cut));
  }
  return { keys: [...out].sort(), own };
}

export function runManifestOrphans(opts: OrphanOptions): OrphanReport {
  const log = opts.log ?? (() => {});
  const { sqlite } = opts;
  const spaces = knownSpaces(sqlite);
  const allKeys: string[] = [...opts.modelKeys];
  const { keys: removed, own } = unconfiguredKeys(sqlite, opts.modelKeys, spaces);
  allKeys.push(...removed);
  const ids = (key: string) => orphanIds(sqlite, key, allKeys, spaces, own.has(key));
  const ownNote = (key: string, n: number) => (own.has(key) ? `, ${n} under "${key}" itself (a removed model's own key, not a space's)` : '');
  const named = opts.model !== undefined && removed.includes(opts.model) ? [opts.model] : []; // a removed model, named on purpose
  const keys = [...opts.modelKeys.filter((k) => !opts.model || k === opts.model), ...named];
  if (opts.model && keys.length === 0) { log(`no embedding model "${opts.model}" is configured`); return { applied: false, models: [], refused: 'unknown model' }; }
  if (!opts.model) {
    for (const key of removed) {
      const o = ids(key);
      log(`${key} (not configured): ${o.legacy.length} row(s) under a "${key}@<space>" key, ${o.oldTenant.length} under a "${key}${LEGACY_TENANT_MANIFEST_SEP}<space>" key${ownNote(key, o.own.length)}; left alone (--model ${key} names it)`);
    }
  }
  const found = keys.map((key) => ({ key, ...ids(key) }));
  const models: OrphanModelReport[] = found.map((f) => ({ key: f.key, legacyKey: f.legacy.length, oldTenantKey: f.oldTenant.length, ...(own.has(f.key) ? { ownKey: f.own.length } : {}), ...(named.includes(f.key) ? { configured: false as const } : {}) }));
  for (const m of models) log(`${m.key}: ${m.legacyKey} row(s) under a "${m.key}@<space>" key, ${m.oldTenantKey} under a "${m.key}${LEGACY_TENANT_MANIFEST_SEP}<space>" key${ownNote(m.key, m.ownKey ?? 0)}`);
  if (!opts.apply) {
    if (models.some((m) => m.legacyKey + m.oldTenantKey + (m.ownKey ?? 0) > 0)) log('dry run: nothing changed. Re-run with --apply to move them to the backup table (they are not deleted).');
    return { applied: false, models };
  }
  sqlite.exec(`CREATE TABLE IF NOT EXISTS ${ORPHANS_TABLE} (id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL, source_file TEXT NOT NULL, model_key TEXT NOT NULL,
    content_hash TEXT NOT NULL, updated_at INTEGER NOT NULL, indexed_at INTEGER NOT NULL, moved_at INTEGER NOT NULL, reason TEXT NOT NULL)`);
  sqlite.transaction(() => {
    found.forEach((f, i) => { models[i].moved = move(sqlite, f.legacy, 'legacy model@space key (#3383)') + move(sqlite, f.oldTenant, 'written to tenants/<id>/ before #3388')
      + move(sqlite, f.own, 'own rows of a removed model key that holds an @ (#3388)'); });
  })();
  for (const m of models) log(`${m.key}: moved ${m.moved} row(s) to ${ORPHANS_TABLE}`);
  return { applied: true, models };
}
