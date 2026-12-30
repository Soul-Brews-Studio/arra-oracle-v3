import { VOCABULARIES } from './builtin.ts';
import type { FieldDef } from './types.ts';

export interface FieldValue { text: string | null; num: number | null }
export type Coerced = { ok: true; values: FieldValue[] } | { ok: false; reason: string };

function one(def: FieldDef, raw: string): FieldValue | string {
  const value = raw.trim();
  if (!value) return 'empty value';
  switch (def.kind) {
    case 'text': case 'ref': return { text: value, num: null };
    case 'url': try { new URL(value); return { text: value, num: null }; } catch { return `not a URL: ${value}`; }
    case 'number': { const n = Number(value); return Number.isFinite(n) ? { text: value, num: n } : `not a number: ${value}`; }
    case 'date': { const ms = Date.parse(value); return Number.isFinite(ms) ? { text: value, num: ms } : `not a date: ${value}`; }
    case 'boolean': {
      const v = value.toLowerCase();
      if (['true', 'yes', '1'].includes(v)) return { text: 'true', num: 1 };
      if (['false', 'no', '0'].includes(v)) return { text: 'false', num: 0 };
      return `not a boolean: ${value}`;
    }
    case 'term': {
      const words = def.vocabulary ? VOCABULARIES[def.vocabulary] : undefined;
      const v = words ? value.toLowerCase() : value;
      return !words || words.includes(v) ? { text: v, num: null } : `"${value}" is not in vocabulary ${def.vocabulary} (${words.join(', ')})`;
    }
    case 'json': try { return { text: JSON.stringify(JSON.parse(value)), num: null }; } catch { return 'not valid JSON'; }
  }
}

/** The values of one frontmatter field, checked against its definition. A `many` field is a `[a, b]` or `a, b` list. */
export function coerceField(def: FieldDef, raw: string): Coerced {
  let parts = [raw];
  if (def.many && def.kind !== 'json') {
    const inner = raw.trim().startsWith('[') && raw.trim().endsWith(']') ? raw.trim().slice(1, -1) : raw;
    parts = inner.split(',').map((p) => p.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    if (!parts.length) return { ok: false, reason: 'empty list' };
  }
  const values: FieldValue[] = [];
  for (const part of parts) {
    const result = one(def, part);
    if (typeof result === 'string') return { ok: false, reason: result };
    values.push(result);
  }
  return { ok: true, values };
}
