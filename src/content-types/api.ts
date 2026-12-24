import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'bun:sqlite';
import { tenantSql } from '../middleware/tenant.ts';
import { contentTypesDir, loadRegistry } from './registry.ts';
import { BASE_LOCKED, BASE_TYPE, buildRegistry, type OwnerFile } from './resolve.ts';
import { BASE_FIELD_NAMES } from './builtin.ts';
import type { ResolvedType } from './types.ts';
import { openRows } from '@/indexer/closed-notes.ts';

/** Notes per type (rows of oracle_documents, chunks included, like the tier counts). One pass over idx_type. */
export function nodeCounts(sqlite: Database): Record<string, number> {
  const { clause: space, params } = tenantSql('d'), clause = `${space}${openRows(sqlite)}`;
  const rows = sqlite.query(`SELECT d.type AS type, COUNT(*) AS n FROM oracle_documents d WHERE 1=1 ${clause} GROUP BY d.type`).all(...params) as Array<{ type: string; n: number }>;
  return Object.fromEntries(rows.map((r) => [r.type, r.n]));
}

/** The shape of one type in every response: the resolved type, its fields (inherited ones marked) and its note count. */
export const typeView = (type: ResolvedType, counts: Record<string, number>) => ({
  key: type.key, label: type.label, extends: type.extends, default_tier: type.default_tier, from: type.from,
  owner: type.owner, feed: type.feed, enabled: type.enabled, origin: type.origin, source: type.source,
  node_count: counts[type.key] ?? 0,
  fields: type.fields.map(({ name, kind, to, vocabulary, required, many, index, auto, declared_in, inherited }) => ({
    name, kind, to: to ?? null, vocabulary: vocabulary ?? null, required: !!required, many: !!many, index: index ?? [], auto: !!auto, declared_in, inherited,
  })),
});

export const listView = (sqlite: Database) => {
  const registry = loadRegistry({ fresh: true });
  const counts = nodeCounts(sqlite);
  return { types: registry.types.map((t) => typeView(t, counts)), total: registry.types.length, errors: registry.errors, dir: contentTypesDir() };
};

export type SaveResult = { ok: true; file: string; type: ResolvedType } | { ok: false; errors: string[] };

/**
 * Write an owner type file after checking it as the registry would load it (the other owner files around it included).
 * Nothing is written when the type, or a type that depends on it, would no longer resolve.
 */
export function saveOwnerType(key: string, body: Record<string, unknown>): SaveResult {
  const dir = contentTypesDir();
  const file = path.join(dir, `${key}.json`);
  if (key === BASE_TYPE && body.enabled === false) return { ok: false, errors: [BASE_LOCKED] };
  let def: Record<string, unknown> = { ...body, key };
  if (body.enabled !== undefined && Object.keys(body).every((k) => k === 'enabled' || k === 'key')) {
    // A switch only: keep what the file already says (or start an overlay of a built-in), change nothing else.
    const known = loadRegistry({ fresh: true }).byKey.has(key);
    if (!known) return { ok: false, errors: [`no content type "${key}"`] };
    def = { ...readOwn(file), key, enabled: body.enabled };
  } else if (body.enabled === undefined) {
    const kept = readOwn(file).enabled; // the editor resends the whole definition: the switch it does not know stays as it was
    if (typeof kept === 'boolean') def.enabled = kept;
  }
  const others = readOthers(dir, file);
  const trial = buildRegistry([...others, { file, raw: def }]);
  const baseline = buildRegistry(others).errors;
  const fresh = trial.errors.filter((e) => !baseline.some((b) => b.key === e.key && b.source === e.source && b.message === e.message));
  if (fresh.length || !trial.byKey.has(key)) {
    const messages = fresh.map((e) => (e.key && e.key !== key ? `${e.key}: ${e.message}` : e.message));
    return { ok: false, errors: messages.length ? messages : ['the type did not resolve'] };
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(def, null, 2)}\n`);
  return { ok: true, file, type: loadRegistry({ fresh: true }).byKey.get(key)! };
}

function readOwn(file: string): Record<string, unknown> {
  try { const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown; return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {}; } catch { return {}; }
}

function readOthers(dir: string, except: string): OwnerFile[] {
  return fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => path.join(dir, n)).filter((f) => f !== except).map((file) => {
      try { return { file, raw: JSON.parse(fs.readFileSync(file, 'utf8')) as unknown }; } catch (err) { return { file, readError: `not valid JSON: ${String(err)}` }; }
    })
    : [];
}

/** Provenance of one node: the base columns, the type's own field values, and the type. null when there is no such row. */
export function provenanceOf(sqlite: Database, id: string) {
  const { clause: space, params } = tenantSql('d'), clause = `${space}${openRows(sqlite)}`;
  const row = sqlite.query(`SELECT d.* FROM oracle_documents d WHERE d.id = ? ${clause}`).get(id, ...params) as Record<string, unknown> | null;
  if (!row) return null;
  const type = loadRegistry({ fresh: true }).byKey.get(String(row.type)) ?? null;
  const values = sqlite.query('SELECT field, delta, value_text, value_num FROM node_field WHERE node_id = ? ORDER BY field, delta').all(id) as Array<{ field: string; delta: number; value_text: string | null; value_num: number | null }>;
  const fields: Record<string, Array<string | number | boolean | null>> = {};
  const kinds = new Map((type?.fields ?? []).map((f) => [f.name, f.kind]));
  for (const v of values) {
    const kind = kinds.get(v.field);
    const value = kind === 'number' || kind === 'date' ? v.value_num : kind === 'boolean' ? v.value_num === 1 : v.value_text;
    (fields[v.field] ??= []).push(value);
  }
  const iso = (ms: unknown) => (typeof ms === 'number' ? new Date(ms).toISOString() : null);
  return {
    id,
    type: String(row.type),
    type_known: !!type,
    provenance: {
      source_kind: row.source_kind ?? null, source_ref: row.source_file, project: row.project ?? null, room: row.room ?? null,
      machine: row.machine ?? null, said_by: row.said_by ?? null, posted_by: row.posted_by ?? null, ingested_by: row.created_by ?? null,
      said_at: typeof row.said_at === 'string' ? row.said_at : iso(row.said_at), /* a date with no time is its text */ ingested_at: iso(row.indexed_at), valid_from: iso(row.valid_time),
    },
    fields,
    own_fields: (type?.fields ?? []).filter((f) => f.declared_in !== 'memory' && !BASE_FIELD_NAMES.has(f.name)).map((f) => f.name),
  };
}
