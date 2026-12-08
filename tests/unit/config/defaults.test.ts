import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_SAFE_VECTOR_ENGINE,
  DEFAULT_VECTOR_COLLECTION,
  detectDefaultVectorBackend,
  sqliteCanLoadExtensions,
} from '@/config/defaults.ts';

describe('default-safe vector backend resolution', () => {
  test('first run resolves the safe default engine without a provider prompt', () => {
    expect(DEFAULT_SAFE_VECTOR_ENGINE).toBe(sqliteCanLoadExtensions() ? 'sqlite-vec' : 'lancedb');
    expect(DEFAULT_VECTOR_COLLECTION).toMatchObject({ key: 'bge-m3', adapter: DEFAULT_SAFE_VECTOR_ENGINE });
    expect(detectDefaultVectorBackend()).toMatchObject({
      engine: DEFAULT_SAFE_VECTOR_ENGINE,
      source: 'first-run-default',
      returningUser: false,
      providerPrompt: false,
      wizard: 'optional',
    });
  });

  test('returning users keep detected backend choices', () => {
    expect(detectDefaultVectorBackend({ configuredEngine: 'lancedb', hasExistingIndex: true })).toMatchObject({
      engine: 'lancedb',
      source: 'detect',
      returningUser: true,
    });
  });
});

describe('sqliteCanLoadExtensions (#3046: Bun SQLite cannot load sqlite-vec)', () => {
  test('ORACLE_SQLITE_EXTENSIONS forces the answer either way', () => {
    expect(sqliteCanLoadExtensions({ ORACLE_SQLITE_EXTENSIONS: '1' })).toBe(true);
    expect(sqliteCanLoadExtensions({ ORACLE_SQLITE_EXTENSIONS: '0' })).toBe(false);
  });
  test('the probe agrees with a real loadExtension attempt', async () => {
    const { Database } = await import('bun:sqlite');
    const db = new Database(':memory:');
    let unsupported = false;
    try { db.loadExtension('/nonexistent/x'); } catch (e) { unsupported = /does not support dynamic extension loading/i.test(String(e)); }
    db.close();
    expect(sqliteCanLoadExtensions({})).toBe(!unsupported);
  });
});
