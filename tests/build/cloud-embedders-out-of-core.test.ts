/**
 * #3125: the openai, gemini and cloudflare-ai embedding backends are not built by core. The `case` is gone from
 * embeddings.ts, their files are gone, and src/vector/embedder-moved.ts is the one place that still knows their names.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOVED_EMBEDDERS } from '@/vector/embedder-moved.ts';

const ROOT = join(import.meta.dir, '..', '..');
const embeddings = readFileSync(join(ROOT, 'src/vector/embeddings.ts'), 'utf8');

describe('cloud embedding backends left core', () => {
  test('embeddings.ts has no case for them', () => {
    expect(embeddings).not.toMatch(/case '(openai|gemini|cloudflare-ai)'/);
  });

  test('their classes and files are gone', () => {
    for (const gone of ['OpenAIEmbeddings', 'GeminiEmbeddings', 'CloudflareAIEmbeddings']) expect(embeddings).not.toContain(gone);
    for (const file of ['src/vector/cloudflare-ai-embeddings.ts', 'src/vector/providers/gemini.ts', 'src/vector/default-embedder.ts']) {
      expect(existsSync(join(ROOT, file)), file).toBe(false);
    }
  });

  test('the names that left are exactly these three, each with its record in docs/RETIRED.md', () => {
    expect(Object.keys(MOVED_EMBEDDERS).sort()).toEqual(['cloudflare-ai', 'gemini', 'openai']);
    const retired = readFileSync(join(ROOT, 'docs/RETIRED.md'), 'utf8');
    for (const name of Object.keys(MOVED_EMBEDDERS)) expect(retired, name).toMatch(new RegExp(`embedding backend \`${name}\``));
  });
});
