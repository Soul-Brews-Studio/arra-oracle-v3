import { expect, test } from 'bun:test';
import {
  clearEmbedderRuntimeStatusForTests,
  formatEmbedderDegradedWarning,
  probeConfiguredEmbedder,
} from '@/vector/embedder-config.ts';
import { clearVectorEnv } from './helpers.ts';

test('boot probe reports unset auto embedder as degraded FTS5-only without network', async () => {
  clearVectorEnv();
  clearEmbedderRuntimeStatusForTests();

  const status = await probeConfiguredEmbedder(undefined, { timeoutMs: 10 });

  expect(status).toMatchObject({
    status: 'degraded',
    provider: 'ollama',
    source: 'auto-default',
    explicit: false,
    reason: 'no embedder configured/reachable — FTS5-only',
  });
  expect(formatEmbedderDegradedWarning(status.provider, status.reason!))
    .toBe('[Oracle] embedder ollama unreachable (no embedder configured/reachable — FTS5-only) → degraded to FTS5-only');
});

test('boot probe turns a provider that left core into degraded status that names it and the plugin to install (#3125)', async () => {
  clearVectorEnv();
  clearEmbedderRuntimeStatusForTests();
  process.env.ORACLE_EMBEDDER = 'openai';

  const status = await probeConfiguredEmbedder(undefined, { timeoutMs: 10 });

  expect(status.status).toBe('degraded');
  expect(status.provider).toBe('openai');
  expect(status.reason).toContain('"openai"');
  expect(status.reason).toContain('arra-embed-openai');
});
