/**
 * Content types (Drupal-style node / content type / field). Every memory is a node of one type; a type lists
 * fields; the FILE is the truth and the database a rebuildable projection (oracle_documents columns for the base
 * provenance fields, node_field rows for a type's own fields).
 */
export const FIELD_KINDS = ['text', 'number', 'date', 'boolean', 'url', 'ref', 'term', 'json'] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];
export const FIELD_INDEXES = ['fts', 'vector', 'filter', 'unique'] as const;
export type FieldIndex = (typeof FIELD_INDEXES)[number];

export interface FieldDef {
  kind: FieldKind;
  /** ref: `person`, `node`, or a content type key. */
  to?: string;
  /** term: the vocabulary the value comes from (a shipped one is checked; an unknown one accepts any word). */
  vocabulary?: string;
  required?: boolean;
  many?: boolean;
  index?: FieldIndex[];
  /** Filled by the system, never read from frontmatter (machine, ingested_at). */
  auto?: boolean;
}

/** How a type shows in Studio's Feed (owner file `feed`): its own tab, and whether the All tab lists it. */
export interface FeedDef { tab?: boolean; all?: boolean; order?: number; label?: { en: string; th: string } }
export interface ResolvedFeed { tab: boolean; all: boolean; order: number; label: { en: string; th: string } }

export type TypeOwner = 'core' | `plugin:${string}`;

export interface TypeDef {
  key: string;
  label: { en: string; th: string };
  extends?: string;
  default_tier?: string;
  /** Folder globs the type's notes come from (informational: the indexer resolves a note's type from its `type:`). */
  from?: string[];
  owner: TypeOwner;
  /** false = switched off (reversible): its folders no longer auto-fill and learn refuses it. Default true; `memory` is always on. */
  enabled?: boolean;
  fields: Record<string, FieldDef>;
  /** Feed placement; unset = no tab, listed in All (the three built-in notes types have a tab). */
  feed?: FeedDef;
}

export interface ResolvedField extends FieldDef {
  name: string;
  /** The type that declares the field: `memory` for a base provenance field, the type's own key for an own field. */
  declared_in: string;
  inherited: boolean;
}

export interface ResolvedType {
  key: string;
  label: { en: string; th: string };
  extends: string | null;
  default_tier: string | null;
  from: string[];
  owner: TypeOwner;
  enabled: boolean;
  /** `builtin` (shipped in code), `override` (built-in plus an owner file), `owner` (an owner file only). */
  origin: 'builtin' | 'override' | 'owner';
  /** Absolute path of the owner JSON file that defines or overrides the type, null for an unmodified built-in. */
  source: string | null;
  feed: ResolvedFeed;
  fields: ResolvedField[];
}

export interface TypeError { key: string | null; source: string | null; message: string }

export const KEY_PATTERN = /^[a-z0-9-]+$/;
export const FIELD_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
