import { describe, expect, test } from 'bun:test';
import { embedderLine, migrationLabel, storageSummaryRows } from '../storage';

const settings = {
  storage: { activeBackend: 'drizzle-sqlite', configuredBackend: 'drizzle-sqlite', defaultBackend: 'drizzle-sqlite', dbPath: '/data/oracle.db', dataDir: '', repoRoot: null },
  migrations: { status: 'current', tablePresent: true, appliedCount: 45, availableCount: 45, pendingCount: 0, latestKnown: '0044_thai_nlp_cache', latestAppliedAt: '2026-12-01T04:40:00.000Z' },
  embedder: { backend: 'none', model: null, collections: [{ key: 'bge-m3', collection: 'oracle_knowledge_bge_m3', model: 'bge-m3', provider: 'ollama', primary: true }] },
};

describe('storage page view-model', () => {
  test('one row per storage fact, blanks read "not configured"', () => {
    const rows = storageSummaryRows(settings);
    expect(rows.map((r) => r.label)).toEqual(['Active backend', 'Database path', 'Data directory', 'Repository root', 'Migration state', 'Latest known']);
    expect(rows[2].value).toBe('not configured');
    expect(rows[3].value).toBe('not configured');
    expect(rows[4]).toMatchObject({ value: 'current', detail: '45/45 migrations applied.' });
  });

  test('migration labels', () => {
    expect(migrationLabel({ storage: {} })).toBe('unknown');
    expect(migrationLabel({ storage: {}, migrations: { tablePresent: false } })).toBe('table missing');
    expect(migrationLabel({ storage: {}, migrations: { tablePresent: true, status: 'behind', pendingCount: 3 } })).toBe('3 pending');
  });

  test('embedder line falls back to the primary collection', () => {
    expect(embedderLine(settings)).toBe('ollama · bge-m3');
    expect(embedderLine({ storage: {} })).toBe('not reported');
  });
});
