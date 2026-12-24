import path from 'node:path';
import { builtinTypes } from './builtin.ts';
import { validateTypeShape } from './validate.ts';
import type { FieldDef, ResolvedField, ResolvedType, TypeDef, TypeError } from './types.ts';

/** One file of the owner's content-types folder: its parsed JSON, or why it could not be read. */
export interface OwnerFile { file: string; raw?: unknown; readError?: string }

export interface Registry {
  types: ResolvedType[];
  byKey: Map<string, ResolvedType>;
  errors: TypeError[];
}

interface Entry { def: TypeDef; origin: ResolvedType['origin']; source: string | null }

const REF_TARGETS = ['person', 'node'];
export const BASE_TYPE = 'memory';
export const BASE_LOCKED = 'memory: the base type of every type cannot be switched off';

/**
 * The type list: the built-ins, plus the owner's files. A file that adds a type, or adds own fields to a built-in
 * (a built-in keeps its fields, its extends and, for `memory`, everything but its label), is checked against the
 * rest; a file that fails is dropped with an error and the registry carries on without it (never a crash).
 */
export function buildRegistry(files: OwnerFile[]): Registry {
  const errors: TypeError[] = [];
  const builtin = new Map(builtinTypes().map((d) => [d.key, d]));
  const entries = new Map<string, Entry>([...builtin].map(([key, def]) => [key, { def, origin: 'builtin', source: null }]));
  const fail = (key: string | null, source: string | null, message: string) => errors.push({ key, source, message });

  for (const file of [...files].sort((a, b) => a.file.localeCompare(b.file))) {
    if (file.readError) { fail(null, file.file, file.readError); continue; }
    const { def, errors: shape } = validateTypeShape(file.raw);
    if (!def) { for (const message of shape) fail(null, file.file, message); continue; }
    if (path.basename(file.file, '.json') !== def.key) { fail(def.key, file.file, `the file name must be ${def.key}.json`); continue; }
    const base = builtin.get(def.key);
    if (!base) { entries.set(def.key, { def, origin: 'owner', source: file.file }); continue; }
    const problems = overrideProblems(base, def, builtin);
    if (problems.length) { for (const message of problems) fail(def.key, file.file, message); continue; }
    const hasLabel = !!(file.raw as { label?: unknown }).label;
    entries.set(def.key, {
      origin: 'override', source: file.file,
      def: { ...base, label: hasLabel ? def.label : base.label, ...(def.from ? { from: def.from } : {}), ...(def.enabled !== undefined ? { enabled: def.enabled } : {}), ...(def.default_tier ? { default_tier: def.default_tier } : {}), feed: { ...base.feed, ...def.feed }, fields: { ...base.fields, ...def.fields } },
    });
  }

  // Cross-type rules; a type that breaks one is dropped (an override falls back to the built-in), then the rest is re-checked.
  for (let changed = true; changed;) {
    changed = false;
    for (const [key, entry] of entries) {
      const problems = linkProblems(key, entries);
      if (!problems.length) continue;
      for (const message of problems) fail(key, entry.source, message);
      if (entry.origin === 'override') entries.set(key, { def: builtin.get(key)!, origin: 'builtin', source: null });
      else entries.delete(key);
      changed = true;
    }
  }

  const types = [...entries.keys()].map((key) => resolveEntry(key, entries));
  return { types, byKey: new Map(types.map((t) => [t.key, t])), errors };
}

function overrideProblems(base: TypeDef, def: TypeDef, builtin: Map<string, TypeDef>): string[] {
  const problems: string[] = [];
  if (base.key === BASE_TYPE && def.enabled === false) problems.push(BASE_LOCKED);
  if (def.extends !== undefined && def.extends !== base.extends) problems.push(`${base.key} is built in: its extends cannot change`);
  const taken = new Set<string>();
  for (let key: string | undefined = base.key; key; key = builtin.get(key)?.extends) for (const name of Object.keys(builtin.get(key)?.fields ?? {})) taken.add(name);
  if (base.key === 'memory' && Object.keys(def.fields).length) problems.push('memory has only its base fields: add fields to a type that extends it');
  else for (const name of Object.keys(def.fields)) if (taken.has(name)) problems.push(`fields.${name}: ${base.key} is built in; an override can only add fields, and ${name} already exists`);
  return problems;
}

function chainOf(key: string, entries: Map<string, Entry>): string[] | null {
  const seen: string[] = [];
  for (let at: string | undefined = key; at; at = entries.get(at)?.def.extends) {
    if (seen.includes(at)) return null;
    seen.push(at);
    if (!entries.has(at)) return null;
  }
  return seen.reverse();
}

function linkProblems(key: string, entries: Map<string, Entry>): string[] {
  const { def } = entries.get(key)!;
  const problems: string[] = [];
  if (def.extends && !entries.has(def.extends)) problems.push(`extends "${def.extends}", which is not a known type`);
  else if (!chainOf(key, entries)) problems.push('extends forms a cycle');
  for (const [name, field] of Object.entries(def.fields)) {
    if (field.kind === 'ref' && field.to && !REF_TARGETS.includes(field.to) && !entries.has(field.to)) problems.push(`fields.${name}.to: "${field.to}" is not a known type (or person, node)`);
  }
  const chain = problems.length ? null : chainOf(key, entries);
  if (chain) {
    const inherited = new Set(chain.slice(0, -1).flatMap((k) => Object.keys(entries.get(k)!.def.fields)));
    for (const name of Object.keys(def.fields)) if (inherited.has(name)) problems.push(`fields.${name}: already defined by a type this one extends`);
  }
  return problems;
}

function resolveEntry(key: string, entries: Map<string, Entry>): ResolvedType {
  const entry = entries.get(key)!;
  const chain = chainOf(key, entries)!;
  const fields: ResolvedField[] = chain.flatMap((k) => Object.entries(entries.get(k)!.def.fields).map(([name, def]: [string, FieldDef]) => ({ name, ...def, declared_in: k, inherited: k !== key })));
  const tier = [...chain].reverse().map((k) => entries.get(k)!.def.default_tier).find(Boolean);
  return {
    key, label: entry.def.label, extends: entry.def.extends ?? null, default_tier: tier ?? null, from: entry.def.from ?? [],
    owner: entry.def.owner, enabled: entry.def.enabled !== false, origin: entry.origin, source: entry.source,
    feed: { tab: entry.def.feed?.tab ?? false, all: entry.def.feed?.all ?? true, order: entry.def.feed?.order ?? 100, label: entry.def.feed?.label ?? entry.def.label }, fields,
  };
}
