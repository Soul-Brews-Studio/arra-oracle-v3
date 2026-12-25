import type { FieldDef, TypeDef } from './types.ts';

/** Vocabularies shipped in code. A term field naming one of these accepts only its words. */
export const VOCABULARIES: Readonly<Record<string, readonly string[]>> = {
  veracity: ['stated', 'inferred', 'tool', 'imported'],
  'decision-status': ['proposed', 'accepted', 'rejected', 'superseded'],
  'source-kind': ['file', 'discord', 'session', 'git', 'web', 'api'],
};

const f = (kind: FieldDef['kind'], rest: Partial<FieldDef> = {}): FieldDef => ({ kind, ...rest });

/**
 * Base provenance fields of `memory` (the Drupal base fields). They are real columns of oracle_documents, so a
 * filter on who said it, where, or when never touches node_field. Mapping of the existing columns: `created_by` is
 * ingested_by, `indexed_at` ingested_at, `source_file` source_ref, `valid_time` valid_from.
 */
export const MEMORY_FIELDS: Record<string, FieldDef> = {
  title: f('text', { index: ['fts'] }),
  body: f('text', { index: ['fts', 'vector'] }),
  kind: f('term'),
  source_kind: f('term', { vocabulary: 'source-kind', index: ['filter'] }),
  source_ref: f('text', { required: true, index: ['unique'] }),
  project: f('text', { index: ['filter'] }),
  room: f('text', { index: ['filter'] }),
  machine: f('text', { auto: true }),
  said_by: f('ref', { to: 'person', required: true, index: ['filter'] }),
  posted_by: f('ref', { to: 'person' }),
  ingested_by: f('text', { auto: true }),
  said_at: f('date', { required: true, index: ['filter'] }),
  ingested_at: f('date', { auto: true }),
  valid_from: f('date'),
  valid_to: f('date'),
  veracity: f('term', { vocabulary: 'veracity', index: ['filter'] }),
};

export const BASE_FIELD_NAMES: ReadonlySet<string> = new Set(Object.keys(MEMORY_FIELDS));

const label = (en: string, th: string) => ({ en, th });

export function builtinTypes(): TypeDef[] {
  return [
    { key: 'memory', label: label('Memory', 'ความทรงจำ'), owner: 'core', fields: MEMORY_FIELDS },
    { key: 'learning', label: label('Learning', 'บทเรียน'), extends: 'memory', owner: 'core', from: ['ψ/memory/learnings/**'], feed: { tab: true, order: 20 }, fields: {} },
    { key: 'retro', label: label('Retrospective', 'บทสรุปงาน'), extends: 'memory', owner: 'core', from: ['ψ/memory/retrospectives/**'], feed: { tab: true, order: 30 }, fields: {} },
    { key: 'principle', label: label('Principle', 'หลักการ'), extends: 'memory', owner: 'core', from: ['ψ/memory/resonance/**', 'ψ/memory/principles/**'], feed: { tab: true, order: 10 }, fields: {} },
    {
      key: 'decision', label: label('Decision', 'การตัดสินใจ'), extends: 'memory', default_tier: 'resonance', owner: 'core',
      from: ['ψ/memory/decisions/**'],
      fields: {
        decided_by: f('ref', { to: 'person', many: true, required: true, index: ['filter'] }),
        status: f('term', { vocabulary: 'decision-status', required: true, index: ['filter'] }),
        replaces: f('ref', { to: 'node' }),
      },
    },
  ];
}
