import os from 'node:os';
import type { Database } from 'bun:sqlite';
import { BASE_FIELD_NAMES } from './builtin.ts';
import { coerceField } from './coerce.ts';
import { frontmatterMap } from './frontmatter-map.ts';
import { isDateOnly, type SaidAt } from './said-at.ts';
import { loadRegistry } from './registry.ts';
import type { ResolvedField, ResolvedType } from './types.ts';

/** What a note's frontmatter says about its node: the provenance columns and the raw values of the type's own fields. */
export interface NodeHint {
  said_by?: string; posted_by?: string; room?: string; ingested_by?: string; said_at?: SaidAt;
  /** Raw frontmatter text of the type's own fields that the note carries. */
  fields: Record<string, string>;
  /** Own required fields the note lacks. */
  missing: number;
}

/** What the last indexing run met; the indexer logs it once at the end (drainNodeReport). */
export const nodeReport = { written: 0, skipped: 0, missingRequired: 0, badProvenance: 0 };
export function drainNodeReport(): typeof nodeReport | null {
  const copy = { ...nodeReport };
  nodeReport.written = nodeReport.skipped = nodeReport.missingRequired = nodeReport.badProvenance = 0;
  return copy.written + copy.skipped + copy.missingRequired + copy.badProvenance ? copy : null;
}

let host: string | null = null;
/** The short host name written to `machine` (m5, not m5.local). */
export const machineName = (): string => (host ??= os.hostname().split('.')[0] || 'unknown');

/** A type's own fields: everything except the base provenance columns and the fields the system fills. */
export const ownFields = (type: ResolvedType | undefined): ResolvedField[] =>
  type ? type.fields.filter((f) => f.declared_in !== 'memory' && !f.auto && !BASE_FIELD_NAMES.has(f.name)) : [];

const first = (map: Map<string, string>, keys: string[]) => { for (const k of keys) { const v = map.get(k); if (v) return v; } return undefined; };

/** Read a note's node hint at parse time. undefined (and no work beyond one regex) when the note says nothing about it. */
export function extractNodeHint(content: string, typeKey: string, dir?: string): NodeHint | undefined {
  if (!content.startsWith('---')) return undefined;
  const map = frontmatterMap(content);
  if (!map) return undefined;
  const hint: NodeHint = { fields: {}, missing: 0 };
  let any = false;
  const said_by = first(map, ['said_by', 'author']); if (said_by) { hint.said_by = said_by; any = true; }
  const posted_by = map.get('posted_by'); if (posted_by) { hint.posted_by = posted_by; any = true; }
  const room = map.get('room'); if (room) { hint.room = room; any = true; }
  const ingested_by = map.get('ingested_by'); if (ingested_by) { hint.ingested_by = ingested_by; any = true; }
  const saidRaw = first(map, ['said_at', 'date']);
  if (saidRaw) {
    const ms = Date.parse(saidRaw);
    if (Number.isFinite(ms)) { hint.said_at = map.get('said_at') === saidRaw && isDateOnly(saidRaw) ? saidRaw : ms; any = true; } else nodeReport.badProvenance++;
  }
  const own = ownFields(loadRegistry({ dir }).byKey.get(typeKey));
  for (const f of own) {
    const raw = map.get(f.name);
    if (raw) { hint.fields[f.name] = raw; any = true; } else if (f.required) hint.missing++;
  }
  return any || hint.missing ? hint : undefined;
}

export interface NodeFieldRow { field: string; delta: number; text: string | null; num: number | null }

/** The node_field rows of one note: valid values only. A bad value is counted and skipped, never thrown. */
export function nodeFieldRows(typeKey: string, hint: NodeHint | undefined, dir?: string): NodeFieldRow[] {
  if (!hint) return [];
  nodeReport.missingRequired += hint.missing;
  const names = Object.keys(hint.fields);
  if (!names.length) return [];
  const own = new Map(ownFields(loadRegistry({ dir }).byKey.get(typeKey)).map((f) => [f.name, f]));
  const rows: NodeFieldRow[] = [];
  for (const name of names) {
    const def = own.get(name);
    if (!def) continue;
    const result = coerceField(def, hint.fields[name]);
    if (!result.ok) { nodeReport.skipped++; continue; }
    result.values.forEach((v, delta) => rows.push({ field: name, delta, text: v.text, num: v.num }));
    nodeReport.written++;
  }
  return rows;
}

/** Replaces a node's node_field rows: prepared once per indexing run, the delete only for a node that was already indexed. */
export function nodeFieldWriter(sqlite: Database) {
  const del = sqlite.prepare('DELETE FROM node_field WHERE node_id = ?');
  const ins = sqlite.prepare('INSERT OR REPLACE INTO node_field (tenant_id, node_id, field, delta, value_text, value_num) VALUES (?, ?, ?, ?, ?, ?)');
  return (tenantId: string, nodeId: string, rows: NodeFieldRow[], existed: boolean) => {
    if (existed) del.run(nodeId);
    for (const r of rows) ins.run(tenantId, nodeId, r.field, r.delta, r.text, r.num);
  };
}
