/**
 * BL-503: the entity sidecar reached ~200k LanceDB versions. Every table open lists
 * `_versions`, so the server spun on lstat. Two causes, both fixed in the adapter:
 * - deleteDocuments committed one version per id;
 * - nothing ever pruned old versions.
 * Runs against real LanceDB in a tmp dir: the claim is about LanceDB's versions.
 */

import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { LanceDBAdapter, resetVersionCleanupStateForTests } from '@/vector/adapters/lancedb.ts';
import type { EmbeddingProvider, EmbedType, VectorDocument } from '@/vector/types.ts';

class FixedEmbedder implements EmbeddingProvider {
  readonly name = 'fixed';
  readonly dimensions = 8;
  async embed(texts: string[], _type?: EmbedType): Promise<number[][]> {
    return texts.map(() => Array.from({ length: 8 }, (_, j) => j * 0.01));
  }
}

const doc = (id: string): VectorDocument => ({
  id, document: id, metadata: { type: 'test' }, vector: Array.from({ length: 8 }, (_, j) => j * 0.02),
});

let base = '';
let adapter: LanceDBAdapter;
const versionFiles = () => fs.readdirSync(path.join(base, 'growth_test.lance', '_versions')).length;
const ENV_KEYS = ['ORACLE_LANCE_CLEANUP_INTERVAL_MS', 'ORACLE_LANCE_CLEANUP_OLDER_THAN_MS'] as const;
const savedEnv: Record<string, string | undefined> = {};

beforeEach(async () => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS = '0'; // automatic cleanup off unless a test turns it on
  resetVersionCleanupStateForTests();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-versions-'));
  adapter = new LanceDBAdapter('growth_test', base, new FixedEmbedder());
  await adapter.connect();
  await adapter.ensureCollection();
});

afterEach(async () => {
  await adapter.close();
  fs.rmSync(base, { recursive: true, force: true });
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key]; else process.env[key] = savedEnv[key];
  }
});

describe('LanceDB version growth', () => {
  it('deleteDocuments commits one delete for many ids and leaves no old version behind', async () => {
    await adapter.addDocuments(Array.from({ length: 20 }, (_, i) => doc(`d-${i}`)));
    const table = (adapter as unknown as { table: { delete(filter: string): Promise<unknown> } }).table;
    const real = table.delete.bind(table);
    let commits = 0;
    table.delete = (filter) => { commits++; return real(filter); };

    await adapter.deleteDocuments(Array.from({ length: 20 }, (_, i) => `d-${i}`).concat("o'missing"));

    expect(commits).toBe(1);
    expect(versionFiles()).toBeLessThanOrEqual(2); // pruned in the same step (#3458)
    expect((await adapter.getStats()).count).toBe(0);
  });

  it('cleanupVersions prunes old versions and keeps the rows', async () => {
    for (let i = 0; i < 6; i++) await adapter.addDocuments([doc(`v-${i}`)]);
    expect(versionFiles()).toBeGreaterThan(6);

    const ran = await adapter.cleanupVersions(0);

    expect(ran).toBe(true);
    expect(versionFiles()).toBeLessThanOrEqual(2);
    expect((await adapter.getStats()).count).toBe(6);
  });

  it('writes trigger cleanup at most once per interval', async () => {
    process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS = '3600000';
    process.env.ORACLE_LANCE_CLEANUP_OLDER_THAN_MS = '0';

    expect(await adapter.maybeCleanupVersions()).toBe(true);
    expect(await adapter.maybeCleanupVersions()).toBe(false);
  });

  it('a failed cleanup does not throw into the write path', async () => {
    const broken = new LanceDBAdapter('growth_test', path.join(base, 'missing-dir'), new FixedEmbedder());
    await broken.connect();
    expect(await broken.cleanupVersions(0)).toBe(false);
    await broken.close();
  });
});
