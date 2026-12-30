import { coerceField } from './coerce.ts';
import { loadRegistry } from './registry.ts';
import { machineName, nodeFieldRows, ownFields, type NodeFieldRow, type NodeHint } from './node.ts';
import { isDateOnly, type SaidAt } from './said-at.ts';

export interface NodeInput { type?: unknown; fields?: unknown; said_by?: unknown; posted_by?: unknown; room?: unknown; said_at?: unknown }

export interface PreparedNode {
  /** The type key written to `type:` and the row (learning when the caller named none). */
  type: string;
  /** Extra frontmatter lines, in order: provenance first, then the type's own fields. */
  lines: Array<[string, string]>;
  /** The oracle_documents provenance columns of the new row. */
  columns: { saidBy: string | null; postedBy: string | null; saidAt: SaidAt | null; room: string | null; machine: string; sourceKind: 'file' };
  /** The node_field rows of the new row. */
  rows: NodeFieldRow[];
}

const scalar = (value: string): string => (/^[A-Za-z0-9][A-Za-z0-9._\/@+ -]*$/.test(value) ? value : JSON.stringify(value));
const oneLine = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim() : null);

function rawOf(kind: string, value: unknown): string | null {
  if (kind === 'json') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => String(v).replace(/[,\[\]\n]/g, ' ').trim()).join(', ')}]`;
  if (value === null || typeof value === 'object') return null;
  return String(value).replace(/\s+/g, ' ').trim();
}

/**
 * oracle_learn's `type`, `fields` and provenance: checked against the type and turned into frontmatter lines (the file
 * is the truth) plus the row's columns. A caller that names a bad type, a bad value or leaves out a required own field is
 * told (the indexer, reading files it did not write, skips instead).
 */
export function prepareNode(input: NodeInput, dir?: string): { ok: true; node: PreparedNode } | { ok: false; error: string } {
  const registry = loadRegistry({ dir });
  const type = input.type === undefined || input.type === null || input.type === '' ? 'learning' : input.type;
  const resolved = typeof type === 'string' ? registry.byKey.get(type) : undefined;
  if (resolved && !resolved.enabled) return { ok: false, error: `content type ${type} is switched off` };
  if (!resolved || typeof type !== 'string') return { ok: false, error: `unknown type ${JSON.stringify(type)}; known types: ${[...registry.byKey.keys()].join(', ')}` };

  const lines: Array<[string, string]> = [];
  const columns: PreparedNode['columns'] = { saidBy: null, postedBy: null, saidAt: null, room: null, machine: machineName(), sourceKind: 'file' };
  for (const [key, col] of [['said_by', 'saidBy'], ['posted_by', 'postedBy'], ['room', 'room']] as const) {
    const raw = input[key];
    if (raw === undefined || raw === null || raw === '') continue;
    const value = oneLine(raw);
    if (!value) return { ok: false, error: `${key} must be a non-empty string` };
    columns[col] = value;
    lines.push([key, scalar(value)]);
  }
  if (input.said_at !== undefined && input.said_at !== null && input.said_at !== '') {
    const text = String(input.said_at).trim();
    const ms = typeof input.said_at === 'number' ? input.said_at : Date.parse(text);
    if (!Number.isFinite(ms) || (/^\d{4}-\d{2}-\d{2}$/.test(text) && !isDateOnly(text))) return { ok: false, error: `said_at is not a date: ${JSON.stringify(input.said_at)}` };
    const saidAt: SaidAt = isDateOnly(text) ? text : ms; // a date with no time stays a date
    columns.saidAt = saidAt;
    lines.push(['said_at', typeof saidAt === 'string' ? saidAt : new Date(saidAt).toISOString()]);
  }

  const given = input.fields;
  if (given !== undefined && (!given || typeof given !== 'object' || Array.isArray(given))) return { ok: false, error: 'fields must be an object of field values' };
  const values = (given ?? {}) as Record<string, unknown>;
  const own = new Map(ownFields(resolved).map((f) => [f.name, f]));
  const hint: NodeHint = { fields: {}, missing: 0 };
  for (const name of Object.keys(values)) if (!own.has(name)) return { ok: false, error: `type ${type} has no field "${name}"; its fields: ${[...own.keys()].join(', ') || '(none)'}` };
  for (const [name, def] of own) {
    const value = values[name];
    if (value === undefined || value === null || value === '') {
      if (def.required) return { ok: false, error: `type ${type}: field "${name}" is required` };
      continue;
    }
    const raw = rawOf(def.kind, value);
    const checked = raw === null ? null : coerceField(def, raw);
    if (!checked || !checked.ok) return { ok: false, error: `field "${name}": ${checked && !checked.ok ? checked.reason : 'not a usable value'}` };
    hint.fields[name] = raw!;
    lines.push([name, def.kind === 'json' || def.many ? raw! : scalar(raw!)]);
  }
  return { ok: true, node: { type, lines, columns, rows: nodeFieldRows(type, hint, dir) } };
}

/** oracle_learn's input schema for a node: its type, own fields and provenance. */
export const nodeInputProperties = {
  type: { type: 'string', description: 'Optional content type key (oracle_type_list), e.g. "decision"; written as type: frontmatter. Default: learning.' },
  fields: { type: 'object', description: "The type's own fields by name (oracle_type_get shows them), e.g. {decided_by: [\"nat\"], status: \"accepted\"}. A required field left out, or a bad value, is refused." },
  said_by: { type: 'string', description: 'Who said it (a person). Written to the frontmatter and the row.' },
  posted_by: { type: 'string', description: 'Who put it here, when that is not who said it.' },
  room: { type: 'string', description: 'The room or channel it was said in.' },
  said_at: { type: 'string', description: 'When it was said (ISO date or datetime), not when it was written down. A date with no time (2026-12-22) is kept as a date.' },
};
