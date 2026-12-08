import { describe, expect, test } from 'bun:test';
import { providesOf } from '@/plugins/provides.ts';
import { manifestSurfaces, normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';

const base = { name: 'embed-fx', version: '1.0.0', entry: 'serve.ts' };
const server = { command: 'bun', args: ['serve.ts'], healthPath: '/health', autostart: true };

describe('plugin.json embedder block', () => {
  test('a manifest with server + embedder normalizes, keeps the block and provides an embedder', () => {
    const manifest = normalizeUnifiedPluginManifest({ ...base, server, embedder: { contract: 1, models: [{ name: 'bge-m3', dimensions: 1024 }] } });
    expect(manifest.embedder).toEqual({ contract: 1, models: [{ name: 'bge-m3', dimensions: 1024 }] });
    expect(manifestSurfaces(manifest)).toContain('server');
    expect(providesOf(manifest)).toEqual(['embedder', 'server']);
  });

  test('no embedder block is as before: nothing provided but the server', () => {
    const manifest = normalizeUnifiedPluginManifest({ ...base, server });
    expect(manifest.embedder).toBeUndefined();
    expect(providesOf(manifest)).toEqual(['server']);
  });

  test('an empty model list is allowed (the service reports its models on /info)', () => {
    expect(() => normalizeUnifiedPluginManifest({ ...base, server, embedder: { contract: 1, models: [] } })).not.toThrow();
  });
});
