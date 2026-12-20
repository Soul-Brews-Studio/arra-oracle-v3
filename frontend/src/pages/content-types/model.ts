import { getLocale } from '@ui-oracle/shared-ui';
import type { ContentType, Field } from '../../api/content-types';

export const BASE_KEY = 'memory';
export const KINDS = ['text', 'number', 'bool', 'date', 'url', 'ref', 'term'] as const;

/** The type's name in the language of the page. */
export const typeLabel = (type: ContentType, locale = getLocale()): string => (locale === 'th' ? type.label.th : type.label.en) || type.key;

/** A type's dot colour: the base is the accent, the rest a stable hue from the key (the server has no colour for types). */
export function colorOf(key: string): string {
  if (key === BASE_KEY) return '#A78BFA';
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${hash} 65% 62%)`;
}

/** "ref → person", "term · status", or just the kind. */
export function kindText(field: Field): string {
  if (field.kind === 'ref' && field.to) return `ref → ${field.to}`;
  if (field.kind === 'term' && field.vocabulary) return `term · ${field.vocabulary}`;
  return field.kind;
}

/** Base first, then the others by name; the base is the type nobody extends from. */
export const sortTypes = (types: ContentType[]): ContentType[] =>
  [...types].sort((a, b) => Number(b.key === BASE_KEY) - Number(a.key === BASE_KEY) || a.key.localeCompare(b.key));

/** The "+N" of the Fields column; the base shows its total. */
export const fieldsCount = (type: ContentType): string => (type.key === BASE_KEY ? String(Object.keys(type.fields).length) : `+${type.own.length}`);

export interface FieldRow { id: string; name: string; field: Field; saved: boolean }

let seq = 0;
export const newId = () => `r${(seq += 1)}`;

export const toRows = (type: ContentType): FieldRow[] => type.own.filter((name) => type.fields[name]).map((name) => ({ id: newId(), name, field: type.fields[name], saved: true }));

export const emptyRow = (): FieldRow => ({ id: newId(), name: '', field: { kind: 'text' }, saved: false });

/** The `fields` body of PUT: the rows by name. A name used twice or a bad one is a problem the page shows before it asks the server. */
export function toFields(rows: FieldRow[]): { fields: Record<string, Field>; problem: 'name' | 'dup' | null } {
  const fields: Record<string, Field> = {};
  for (const row of rows) {
    const name = row.name.trim();
    if (!/^[a-z][a-z0-9_]*$/.test(name)) return { fields, problem: 'name' };
    if (name in fields) return { fields, problem: 'dup' };
    fields[name] = row.field;
  }
  return { fields, problem: null };
}

export const dropRow = (rows: FieldRow[], from: string, to: string): FieldRow[] => {
  const moved = rows.find((row) => row.id === from);
  if (!moved) return rows;
  const rest = rows.filter((row) => row.id !== from);
  const at = rest.findIndex((row) => row.id === to);
  return at < 0 ? rows : [...rest.slice(0, at), moved, ...rest.slice(at)];
};
