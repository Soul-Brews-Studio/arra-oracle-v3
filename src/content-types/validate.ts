import { FIELD_INDEXES, FIELD_KINDS, FIELD_NAME_PATTERN, KEY_PATTERN, type FieldDef, type FieldIndex, type FieldKind, type FeedDef, type TypeDef, type TypeOwner } from './types.ts';

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v: unknown, max = 120): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function validateField(name: string, raw: unknown, errors: string[]): FieldDef | null {
  const at = `fields.${name}`;
  if (!FIELD_NAME_PATTERN.test(name)) { errors.push(`${at}: field names match ^[a-z][a-z0-9_]*$`); return null; }
  if (!isObject(raw)) { errors.push(`${at}: must be an object`); return null; }
  const before = errors.length;
  if (!FIELD_KINDS.includes(raw.kind as FieldKind)) errors.push(`${at}.kind: must be one of ${FIELD_KINDS.join(', ')}`);
  if (raw.to !== undefined && (!isText(raw.to) || !/^[a-z0-9-]+$/.test(raw.to))) errors.push(`${at}.to: must be a type key, "person" or "node"`);
  if (raw.kind === 'ref' && raw.to === undefined) errors.push(`${at}.to: a ref field needs "to"`);
  if (raw.to !== undefined && raw.kind !== 'ref') errors.push(`${at}.to: only a ref field has "to"`);
  if (raw.vocabulary !== undefined && (!isText(raw.vocabulary) || !KEY_PATTERN.test(raw.vocabulary))) errors.push(`${at}.vocabulary: must match ^[a-z0-9-]+$`);
  if (raw.vocabulary !== undefined && raw.kind !== 'term') errors.push(`${at}.vocabulary: only a term field has a vocabulary`);
  for (const flag of ['required', 'many', 'auto'] as const) if (raw[flag] !== undefined && typeof raw[flag] !== 'boolean') errors.push(`${at}.${flag}: must be true or false`);
  if (raw.index !== undefined && (!Array.isArray(raw.index) || raw.index.some((i) => !FIELD_INDEXES.includes(i as FieldIndex)))) errors.push(`${at}.index: a list of ${FIELD_INDEXES.join(', ')}`);
  if (errors.length > before) return null;
  const def: FieldDef = { kind: raw.kind as FieldKind };
  if (raw.to !== undefined) def.to = raw.to as string;
  if (raw.vocabulary !== undefined) def.vocabulary = raw.vocabulary as string;
  if (raw.required !== undefined) def.required = raw.required as boolean;
  if (raw.many !== undefined) def.many = raw.many as boolean;
  if (raw.auto !== undefined) def.auto = raw.auto as boolean;
  if (raw.index !== undefined) def.index = [...new Set(raw.index as FieldIndex[])];
  return def;
}

function validateFeed(raw: unknown, errors: string[]): FeedDef | undefined {
  if (raw === undefined) return undefined;
  if (!isObject(raw)) { errors.push('feed: {"tab": bool, "all": bool, "order": number, "label": {"en","th"}}'); return undefined; }
  const feed: FeedDef = {};
  for (const flag of ['tab', 'all'] as const) {
    if (raw[flag] === undefined) continue;
    if (typeof raw[flag] === 'boolean') feed[flag] = raw[flag] as boolean; else errors.push(`feed.${flag}: must be true or false`);
  }
  if (raw.order !== undefined) { if (typeof raw.order === 'number' && Number.isFinite(raw.order)) feed.order = raw.order; else errors.push('feed.order: must be a number'); }
  if (raw.label !== undefined) {
    if (isObject(raw.label) && isText(raw.label.en) && (raw.label.th === undefined || isText(raw.label.th))) feed.label = { en: raw.label.en, th: (raw.label.th as string | undefined) ?? raw.label.en };
    else errors.push('feed.label: {"en": string, "th": string}');
  }
  return feed;
}

/** Shape check of one type definition (an owner JSON file). Cross-type rules (extends, refs, cycles) live in resolve.ts. */
export function validateTypeShape(raw: unknown): { def: TypeDef | null; errors: string[] } {
  const errors: string[] = [];
  if (!isObject(raw)) return { def: null, errors: ['the file must hold one JSON object'] };
  if (!isText(raw.key, 60) || !KEY_PATTERN.test(raw.key)) errors.push('key: required, matches ^[a-z0-9-]+$ (1-60 chars)');
  let label = { en: String(raw.key ?? ''), th: String(raw.key ?? '') };
  if (raw.label !== undefined) {
    if (isObject(raw.label) && isText(raw.label.en) && (raw.label.th === undefined || isText(raw.label.th))) label = { en: raw.label.en, th: (raw.label.th as string | undefined) ?? raw.label.en };
    else errors.push('label: {"en": string, "th": string}');
  }
  if (raw.extends !== undefined && (!isText(raw.extends, 60) || !KEY_PATTERN.test(raw.extends))) errors.push('extends: a type key');
  if (raw.default_tier !== undefined && (!isText(raw.default_tier, 60) || !KEY_PATTERN.test(raw.default_tier))) errors.push('default_tier: a tier key');
  if (raw.from !== undefined && (!Array.isArray(raw.from) || raw.from.some((g) => !isText(g, 200)))) errors.push('from: a list of folder globs');
  if (raw.owner !== undefined && !(typeof raw.owner === 'string' && /^(core|plugin:[a-z0-9-]+)$/.test(raw.owner))) errors.push('owner: "core" or "plugin:<name>"');
  if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') errors.push('enabled: must be true or false');
  const feed = validateFeed(raw.feed, errors);
  const fields: Record<string, FieldDef> = {};
  if (raw.fields !== undefined && !isObject(raw.fields)) errors.push('fields: an object of field definitions');
  else for (const [name, value] of Object.entries(raw.fields ?? {})) { const def = validateField(name, value, errors); if (def) fields[name] = def; }
  if (errors.length) return { def: null, errors };
  return {
    errors,
    def: {
      key: raw.key as string, label, owner: (raw.owner as TypeOwner | undefined) ?? 'core', fields,
      ...(feed ? { feed } : {}),
      ...(raw.enabled !== undefined ? { enabled: raw.enabled as boolean } : {}),
      ...(raw.extends !== undefined ? { extends: raw.extends as string } : {}),
      ...(raw.default_tier !== undefined ? { default_tier: raw.default_tier as string } : {}),
      ...(raw.from !== undefined ? { from: raw.from as string[] } : {}),
    },
  };
}
