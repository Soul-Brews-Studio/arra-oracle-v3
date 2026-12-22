import { describe, expect, test } from 'bun:test';
import {
  adapterStatus, currentAdapter, draftFrom, healthStats, isDirty, parseVectorConfig, patchAllCollections, toRows,
} from '../config';

const body = {
  source: 'file',
  engine: 'lancedb',
  enabled: true,
  resolution: { engine: 'sqlite-vec', source: 'first-run-default' },
  config: {
    collections: {
      turbo: { collection: 'oracle_turbo', model: 'bge-m3', provider: 'ollama', adapter: 'lancedb', service: 'turbovec', endpoint: 'http://127.0.0.1:8082' },
      nomic: { collection: 'oracle_knowledge', model: 'nomic-embed-text', provider: 'ollama', adapter: 'nope', enabled: false, primary: true },
    },
  },
  doc_counts: { turbo: 12 },
  health: { turbo: { ok: true, status: 'ok' } },
};

describe('vector config parser', () => {
  test('preserves service registry endpoint metadata for a collection with a service', () => {
    const rows = toRows(parseVectorConfig(body));
    expect(rows.find((r) => r.key === 'turbo')).toMatchObject({
      adapter: 'lancedb', service: 'turbovec', endpoint: 'http://127.0.0.1:8082', count: 12, enabled: true,
    });
  });

  test('unknown adapters fall back to sqlite-vec; enabled/primary flags survive', () => {
    const cfg = parseVectorConfig(body);
    expect(cfg.collections.nomic).toMatchObject({ adapter: 'sqlite-vec', enabled: false, primary: true });
    expect(cfg.resolutionEngine).toBe('sqlite-vec');
    expect(cfg.source).toBe('file');
  });

  test('garbage input gives an empty, usable config', () => {
    const cfg = parseVectorConfig('nope');
    expect(cfg.collections).toEqual({});
    expect(cfg.engine).toBe('sqlite-vec');
  });

  test('health stats, adapter status, current adapter', () => {
    const rows = toRows(parseVectorConfig(body));
    expect(healthStats(rows).summary).toBe('1/1 enabled connections healthy · 0 down · 1 disabled');
    expect(adapterStatus(rows)).toBe('2 collections · lancedb 1 · sqlite-vec 1 · 1/2 healthy');
    expect(currentAdapter(rows)).toBe('mixed');
  });

  test('draft dirtiness and patch-all body', () => {
    const cfg = parseVectorConfig(body);
    const row = toRows(cfg)[0];
    const draft = draftFrom(row);
    expect(isDirty(row, draft)).toBe(false);
    expect(isDirty(row, { ...draft, model: 'other' })).toBe(true);
    const patch = patchAllCollections(cfg, { enabled: true });
    expect(Object.values(patch.collections).every((c) => c.enabled)).toBe(true);
  });
});
