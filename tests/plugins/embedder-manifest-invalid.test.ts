import { describe, expect, test } from 'bun:test';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';

const base = { name: 'embed-fx', version: '1.0.0', entry: 'serve.ts', server: { command: 'bun' } };

describe('plugin.json embedder block, rejected', () => {
  test('each malformed block names its field', () => {
    const cases: Array<[unknown, RegExp]> = [
      ['yes', /embedder must be an object/],
      [[], /embedder must be an object/],
      [{ models: [] }, /embedder.contract must be 1/],
      [{ contract: 2, models: [] }, /embedder.contract must be 1/],
      [{ contract: 1 }, /embedder.models must be an array/],
      [{ contract: 1, models: [{ dimensions: 4 }] }, /embedder.models\[\].name/],
      [{ contract: 1, models: [{ name: 'm', dimensions: 0 }] }, /embedder.models.m.dimensions/],
      [{ contract: 1, models: [{ name: 'm', dimensions: 1.5 }] }, /embedder.models.m.dimensions/],
      [{ contract: 1, models: [{ name: 'm', dimensions: '4' }] }, /embedder.models.m.dimensions/],
    ];
    for (const [embedder, message] of cases) {
      expect(() => normalizeUnifiedPluginManifest({ ...base, embedder })).toThrow(message);
    }
  });
});
