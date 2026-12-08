/**
 * One way to build an embedding provider (#3124). The factory, the health probe and `index-model.ts` all go through
 * src/vector/embedder-resolver.ts, so the choice a collection makes (a registered service, a backend, a chain)
 * applies the same way everywhere. A second `createEmbeddingProvider(` call elsewhere is a second path that never dies.
 *
 * Allowed: the resolver, the definition (embeddings.ts) and the Test provider API (provider-api.ts), which builds an
 * arbitrary provider on request and never serves a collection.
 */
import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
const ALLOWED = new Set(['src/vector/embedder-resolver.ts', 'src/vector/embeddings.ts', 'src/vector/provider-api.ts']);
/** Tracked plus untracked-but-not-ignored, so a new file is checked before it is staged. */
const sources = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'cli', 'scripts', 'tools'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter((file) => /\.(ts|tsx)$/.test(file));
const callers = (needle: string) => [...new Set(sources)].filter((file) => readFileSync(join(ROOT, file), 'utf8').includes(needle));

describe('one embedding provider path', () => {
  test('createEmbeddingProvider( is called only by the resolver, its definition and the Test provider API', () => {
    expect(callers('createEmbeddingProvider(').filter((file) => !ALLOWED.has(file))).toEqual([]);
  });

  test('a store adapter never builds its provider: it is handed one', () => {
    const adapters = sources.filter((file) => file.startsWith('src/vector/adapters/'));
    expect(adapters.length).toBeGreaterThan(0);
    expect(callers('createEmbeddingProvider').filter((file) => file.startsWith('src/vector/adapters/'))).toEqual([]);
  });

  test('the resolver is in use: the factory, the probe and index-model import it', () => {
    for (const file of ['src/vector/factory.ts', 'src/vector/embedder-config.ts', 'src/scripts/index-model.ts']) {
      expect(readFileSync(join(ROOT, file), 'utf8')).toContain('embedder-resolver.ts');
    }
  });
});
