/**
 * `vectors manifest-orphans [--model k] [--apply]` (#3388). Two kinds of manifest row no run reads any more:
 *   - `<model>@<space>`: the key a named space used before #3383 (now `<model>#space:<space>`);
 *   - `<model>#tenant:<space>`: the key #3383 shipped. Those runs sent vectors to tenants/<id>/, so the rows claim vectors the
 *     shared store never got; the key moved to `#space:` and these rows are never read again.
 * Rows of either kind under a model key that is no longer configured are counted too ("not configured") and left alone, unless
 * `--model <that key>` names it: a removed model is the operator's call, not a default.
 * A key `<a>@<b>` is a space's old row only when `<b>` is a space this server knows: a `tenants` row, a tenant_id in any table
 * (documents, traces, member tokens), or an id in the token / API-key / private-space settings. Otherwise it is taken for the
 * whole key of a removed model that has an `@` in its name (`embed@v2`): a third kind, "own key", reported apart under that
 * full key and moved only when `--model <full key>` names it. The name alone cannot settle it, so the output says so both
 * ways: each `<model>@<space>` key that is counted is listed with how it was read, and an "own key" line says it may be a
 * space that has no row left. `<model>@<x>@<space>` under a configured `<model>` is reported as removed model `<model>@<x>`.
 * Dry run (default) prints counts per model and kind, nothing else. --apply MOVES the rows into `vector_index_manifest_orphans`
 * (the same columns plus when and why) and then removes them from the live table, in one transaction: nothing is deleted
 * for good, and a named space simply re-embeds once on its next run. The backup table is created here, not in the app schema:
 * it is an operator artifact no route reads.
 */
import type { Database } from 'bun:sqlite';
import { everySpaceIdStored } from '@/db/every-space-id.ts';
import { namedSpaces } from '@/middleware/named-spaces.ts';
import { LEGACY_TENANT_MANIFEST_SEP, TENANT_MANIFEST_SEP } from '@/vector/manifest-key.ts';

type Db = Pick<Database, 'prepare' | 'exec' | 'transaction'>;
export const ORPHANS_TABLE = 'vector_index_manifest_orphans';
const TENANT_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/;

export interface OrphanOptions { sqlite: Db; modelKeys: string[]; apply: boolean; model?: string; log?: (line: string) => void; env?: Record<string, string | undefined> }
export interface OrphanModelReport { key: string; legacyKey: number; oldTenantKey: number; /** rows under a removed model's own key that holds an `@` */ ownKey?: number; moved?: number; configured?: false }
export interface OrphanReport { applied: boolean; models: OrphanModelReport[]; refused?: string }
type Row = { id: string; chunk_id: string; model_key: string };

/** Every space id this server knows, lowercased: any table with a tenant_id, the tenants table, and the ids the settings name. */
function knownSpaces(sqlite: Db, env: Record<string, string | undefined>, log: (line: string) => void): Set<string> {
  const out = new Set<string>();
  try { for (const id of everySpaceIdStored(sqlite)) out.add(id); } catch (error) {
    log(`warning: the spaces of this database could not all be read (${error instanceof Error ? error.message : String(error)}); a "<model>@<space>" key of a space that was missed is listed as a model's own key and left alone`);
  }
  const named = namedSpaces(env, () => []); // the settings half only: the stored half is read above, from this database
  for (const id of named.ids) out.add(id);
  if (!named.complete) log('warning: a token or API-key setting does not parse; a space it names may be missed');
  return out;
}
const spaceAfterAt = (k: string, spaces: Set<string>) => spaces.has(k.slice(k.lastIndexOf('@') + 1).toLowerCase());

/** The ids of this model's orphan rows, by kind. `own`: the rows of a removed model whose key is `key` itself and holds an `@`. */
function orphanIds(sqlite: Db, key: string, allKeys: string[], spaces: Set<string>, removedOwn: boolean): { legacy: string[]; oldTenant: string[]; own: string[] } {
  // A longer key that itself starts with `<key>@` (keys 'm' and 'm@v2') is a model of its own, not a space of 'm': the longest key wins.
  const isOtherModel = (k: string) => allKeys.some((o) => o.length > key.length && (k === o || k.startsWith(`${o}@`) || k.startsWith(`${o}${LEGACY_TENANT_MANIFEST_SEP}`)));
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
    const cut = old ? k.indexOf(LEGACY_TENANT_MANIFEST_SEP) : k.lastIndexOf('@');
    // `<configured>@<space>` and `<configured>#tenant:<space>` are that model's; `<configured>@<x>@<space>` is removed model `<configured>@<x>`'s
    if (configured.some((c) => k.startsWith(`${c}#`) || (k.startsWith(`${c}@`) && cut === c.length))) continue;
    if (cut > 0 && !k.slice(0, cut).includes('#')) out.add(k.slice(0, cut));
  }
  // a key seen as a model through its `<key>@<space>` rows: rows under the key itself are its own, even when its tail is also a space id
  for (const k of out) if (k.includes('@') && !configured.includes(k) && sqlite.prepare('SELECT 1 FROM vector_index_manifest WHERE model_key = ? LIMIT 1').get(k)) own.add(k);
  return { keys: [...out].sort(), own };
}

export function runManifestOrphans(opts: OrphanOptions): OrphanReport {
  const log = opts.log ?? (() => {});
  const { sqlite } = opts;
  const spaces = knownSpaces(sqlite, opts.env ?? process.env, log);
  const allKeys: string[] = [...opts.modelKeys];
  const { keys: removed, own } = unconfiguredKeys(sqlite, opts.modelKeys, spaces);
  allKeys.push(...removed);
  const ids = (key: string) => orphanIds(sqlite, key, allKeys, spaces, own.has(key));
  const ownNote = (key: string, n: number) => (own.has(key) ? `, ${n} under "${key}" itself (read as a removed model's own key: no space "${key.slice(key.lastIndexOf('@') + 1)}" is known here; if that was a space with no row left, these are its old rows)` : '');
  /** Each `<model>@<space>` key counted for `key`: the name cannot say whether it was a space's row or a model key of its own. */
  const readAs = (key: string) => {
    const counted = sqlite.prepare('SELECT model_key AS k, COUNT(*) AS n FROM vector_index_manifest WHERE model_key LIKE ? GROUP BY model_key ORDER BY model_key').all(`${key}@%`) as Array<{ k: string; n: number }>;
    for (const { k, n } of counted) {
      const space = k.slice(key.length + 1);
      if (!k.startsWith(`${key}@`) || !TENANT_ID.test(space) || !spaces.has(space.toLowerCase()) || allKeys.some((o) => o.length > key.length && (k === o || k.startsWith(`${o}@`)))) continue;
      log(`  note: "${k}" (${n} row(s)) is read as space "${space}"'s old rows of "${key}"; if "${k}" was a model key of its own, they are that model's rows`);
    }
  };
  const named = opts.model !== undefined && removed.includes(opts.model) ? [opts.model] : []; // a removed model, named on purpose
  const keys = [...opts.modelKeys.filter((k) => !opts.model || k === opts.model), ...named];
  if (opts.model && keys.length === 0) { log(`no embedding model "${opts.model}" is configured`); return { applied: false, models: [], refused: 'unknown model' }; }
  if (!opts.model) {
    for (const key of removed) {
      const o = ids(key);
      log(`${key} (not configured): ${o.legacy.length} row(s) under a "${key}@<space>" key, ${o.oldTenant.length} under a "${key}${LEGACY_TENANT_MANIFEST_SEP}<space>" key${ownNote(key, o.own.length)}; left alone (--model ${key} names it)`);
      readAs(key);
    }
  }
  const found = keys.map((key) => ({ key, ...ids(key) }));
  const models: OrphanModelReport[] = found.map((f) => ({ key: f.key, legacyKey: f.legacy.length, oldTenantKey: f.oldTenant.length, ...(own.has(f.key) ? { ownKey: f.own.length } : {}), ...(named.includes(f.key) ? { configured: false as const } : {}) }));
  for (const m of models) { log(`${m.key}: ${m.legacyKey} row(s) under a "${m.key}@<space>" key, ${m.oldTenantKey} under a "${m.key}${LEGACY_TENANT_MANIFEST_SEP}<space>" key${ownNote(m.key, m.ownKey ?? 0)}`); readAs(m.key); }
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
