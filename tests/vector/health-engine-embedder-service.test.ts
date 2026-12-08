import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configPath, generateDefaultConfig, writeVectorConfig } from '@/vector/config.ts';
import { readVectorBackendHealth } from '@/vector/health.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'health-engine-service-'));
process.env.ORACLE_DATA_DIR = dir;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

test('a collection that names an embedding service carries its name in the health engine row; one that does not has no such field', async () => {
  const config = generateDefaultConfig();
  config.collections = {
    named: { collection: 'c_named', model: 'bge-m3', provider: 'ollama', adapter: 'lancedb', primary: true, embedder: { backend: 'remote', service: 'gpu' } },
    plain: { collection: 'c_plain', model: 'bge-m3', provider: 'ollama', adapter: 'lancedb' },
  };
  writeVectorConfig(config, configPath(dir));
  const { engines } = await readVectorBackendHealth();
  expect(engines.find((e) => e.key === 'named')?.embedderService).toBe('gpu');
  expect(engines.find((e) => e.key === 'plain')).not.toHaveProperty('embedderService');
});
