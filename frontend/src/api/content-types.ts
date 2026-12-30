// Content types client (branch feat/content-types-api). If the server changes a shape, this is the one file to touch.
// Answers may come bare or wrapped in the `{ success, data }` envelope: readApiJson unwraps both.
import { API_BASE } from './oracle';
import { readApiJson, unwrapEnvelope } from './envelope';

export interface Field {
  kind: string;
  to?: string;
  vocabulary?: string;
  required?: boolean;
  many?: boolean;
  index?: string[];
  auto?: boolean;
}

export interface ContentType {
  key: string;
  label: { en: string; th: string };
  extends: string | null;
  default_tier: string | null;
  from: string[];
  owner: string;
  installed: boolean;
  /** false = switched off by the owner (reversible); the type stays listed. */
  enabled: boolean;
  nodes: number;
  fields: Record<string, Field>;
  own: string[];
  inherited: string[];
  file: string | null;
}

export interface ContentTypeList { types: ContentType[]; errors: string[] }

/** What PUT sends: the saved fields of the type (its own), plus the settings the editor does not change yet. */
export interface ContentTypeSave {
  label?: { en: string; th: string };
  extends?: string | null;
  default_tier?: string | null;
  from?: string[];
  fields: Record<string, Field>;
}

/** What the on/off switch sends: only `enabled`; the server keeps the rest of the definition. */
export interface ContentTypeSwitch { enabled: boolean }

/** The facts about one document: who, where, when, source (GET /api/documents/:id/provenance). Times are ms or null. */
export interface Provenance {
  id: string;
  type: string | null;
  said_by: string | null;
  posted_by: string | null;
  ingested_by: string | null;
  machine: string | null;
  room: string | null;
  project: string | null;
  /** ms, or the text `YYYY-MM-DD` when only a date was said (#3432): shown as that date, never as a moment. */
  said_at: number | string | null;
  ingested_at: number | null;
  source_kind: string | null;
  source_ref: string | null;
  veracity: string | null;
  valid_from: number | null;
  valid_to: number | null;
  fields: Record<string, unknown>;
}

/** PUT answered 400: the list of reasons is what the page shows. */
export class ContentTypeSaveError extends Error {
  readonly errors: string[];
  constructor(message: string, errors: string[]) { super(message); this.errors = errors; }
}

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
/** A time as ms: the server sends ISO strings (provenance) or ms numbers. */
const time = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value) { const ms = Date.parse(value); return Number.isFinite(ms) ? ms : null; }
  return null;
};

export function parseField(raw: unknown): Field {
  const f = record(raw);
  const field: Field = { kind: text(f.kind) ?? 'text' };
  if (text(f.to)) field.to = text(f.to) as string;
  if (text(f.vocabulary)) field.vocabulary = text(f.vocabulary) as string;
  if (f.required === true) field.required = true;
  if (f.many === true) field.many = true;
  if (f.auto === true) field.auto = true;
  if (Array.isArray(f.index)) field.index = strings(f.index);
  return field;
}

export function parseContentType(raw: unknown): ContentType {
  const r = record(raw);
  const label = record(r.label);
  const key = text(r.key) ?? '';
  const fields: Record<string, Field> = {};
  const own: string[] = strings(r.own);
  const inherited: string[] = strings(r.inherited);
  if (Array.isArray(r.fields)) {
    // the server's form: [{ name, kind, ..., declared_in, inherited }] (inherited first)
    for (const item of r.fields) {
      const f = record(item);
      const name = text(f.name);
      if (!name) continue;
      fields[name] = parseField(f);
      if (!r.own && !r.inherited) (f.inherited === true ? inherited : own).push(name);
    }
  } else {
    for (const [name, value] of Object.entries(record(r.fields))) fields[name] = parseField(value);
  }
  return {
    key,
    label: { en: text(label.en) ?? key, th: text(label.th) ?? text(label.en) ?? key },
    extends: text(r.extends),
    default_tier: text(r.default_tier),
    from: strings(r.from),
    owner: text(r.owner) ?? '',
    installed: r.installed !== false,
    enabled: r.enabled !== false,
    nodes: num(r.nodes) ?? num(r.node_count) ?? 0,
    fields,
    own,
    inherited,
    file: text(r.file) ?? text(r.source),
  };
}

export function parseContentTypes(body: unknown): ContentTypeList {
  const r = record(unwrapEnvelope<unknown>(body));
  return { types: Array.isArray(r.types) ? r.types.map(parseContentType) : [], errors: strings(r.errors) };
}

export function parseProvenance(body: unknown): Provenance {
  const top = record(unwrapEnvelope<unknown>(body));
  // the server nests the facts under `provenance` and keeps id / type / fields at the top
  const r = { ...record(top.provenance), id: top.id, type: top.type, fields: top.fields, ...('said_by' in top ? top : {}) } as Record<string, unknown>;
  return {
    id: text(r.id) ?? '', type: text(r.type), said_by: text(r.said_by), posted_by: text(r.posted_by), ingested_by: text(r.ingested_by),
    machine: text(r.machine), room: text(r.room), project: text(r.project), said_at: typeof r.said_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.said_at) ? r.said_at : time(r.said_at), ingested_at: time(r.ingested_at),
    source_kind: text(r.source_kind), source_ref: text(r.source_ref), veracity: text(r.veracity), valid_from: time(r.valid_from), valid_to: time(r.valid_to),
    fields: record(r.fields),
  };
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init?.body) headers['Content-Type'] = 'application/json';
  return readApiJson<T>(await fetch(`${API_BASE}${path}`, { ...init, headers }), `/api${path}`);
}

export interface ContentTypesClient {
  list(): Promise<ContentTypeList>;
  get(key: string): Promise<ContentType>;
  save(key: string, body: ContentTypeSave): Promise<ContentType>;
  setEnabled(key: string, enabled: boolean): Promise<ContentType>;
}

export const contentTypesClient: ContentTypesClient = {
  async list() { return parseContentTypes(await call<unknown>('/content-types')); },
  async get(key) { return parseContentType(await call<unknown>(`/content-types/${encodeURIComponent(key)}`)); },
  save: (key, body) => putType(key, body),
  setEnabled: (key, enabled) => putType(key, { enabled }),
};

async function putType(key: string, body: ContentTypeSave | ContentTypeSwitch): Promise<ContentType> {
  const path = `/content-types/${encodeURIComponent(key)}`;
  const response = await fetch(`${API_BASE}${path}`, { method: 'PUT', headers: { accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (response.status === 400) {
    const failed = record(await response.json().catch(() => ({})));
    throw new ContentTypeSaveError(text(failed.error) ?? 'invalid content type', strings(failed.errors));
  }
  const saved = record(unwrapEnvelope<unknown>(await readApiJson<unknown>(response, `/api${path}`)));
  return parseContentType(saved.type ?? saved);
}

export async function fetchProvenance(id: string): Promise<Provenance> {
  return parseProvenance(await call<unknown>(`/documents/${encodeURIComponent(id)}/provenance`));
}
