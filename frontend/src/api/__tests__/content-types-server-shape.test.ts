/** The parser reads the shapes the backend (PR #3219) really sends: fields as a list, node_count, nested provenance, ISO times. */
import { expect, test } from 'bun:test';
import { parseContentTypes, parseProvenance } from '../content-types';

test('a type with fields as a list splits own and inherited, and reads node_count and source', () => {
  const body = { success: true, data: { types: [{ key: 'decision', label: { en: 'Decision', th: 'การตัดสินใจ' }, extends: 'memory', default_tier: 'resonance', from: [], owner: 'core', origin: 'builtin', source: null, node_count: 3,
    fields: [{ name: 'said_by', kind: 'ref', to: 'person', required: true, declared_in: 'memory', inherited: true }, { name: 'decided_by', kind: 'ref', to: 'person', many: true, required: true, declared_in: 'decision', inherited: false }] }], errors: [] } };
  const [t] = parseContentTypes(body).types;
  expect(t.nodes).toBe(3);
  expect(t.inherited).toEqual(['said_by']);
  expect(t.own).toEqual(['decided_by']);
  expect(t.fields.decided_by).toEqual({ kind: 'ref', to: 'person', required: true, many: true });
});

test('provenance nested under `provenance` with ISO times reads into ms', () => {
  const p = parseProvenance({ success: true, data: { id: 'd1', type: 'decision', type_known: true, provenance: { source_kind: 'file', source_ref: 'ψ/a.md', said_by: 'nat', machine: 'm5', said_at: '2026-10-22T02:14:00.000Z', ingested_at: '2026-12-20T11:42:00.000Z' }, fields: { decided_by: ['nat', 'boy'] }, own_fields: ['decided_by'] } });
  expect(p.said_by).toBe('nat');
  expect(p.machine).toBe('m5');
  expect(p.said_at).toBe(Date.parse('2026-10-22T02:14:00.000Z'));
  expect(p.fields.decided_by).toEqual(['nat', 'boy']);
});
