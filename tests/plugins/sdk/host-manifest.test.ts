/** The `host` block of plugin.json: shape errors skip the plugin; unknown names are the loader's call (sdk-range.test.ts). */
import { describe, expect, test } from 'bun:test';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';
import { hostRefusal, validateHostManifest } from '@/plugins/sdk/manifest.ts';

const base = { name: 'p', version: '1.0.0', entry: './index.ts' };

describe('host block', () => {
  test('absent, empty and full are fine', () => {
    expect(() => normalizeUnifiedPluginManifest(base)).not.toThrow();
    expect(() => normalizeUnifiedPluginManifest({ ...base, host: {} })).not.toThrow();
    expect(normalizeUnifiedPluginManifest({ ...base, host: { needs: ['db'], write: ['db'] } }).host).toEqual({ needs: ['db'], write: ['db'] });
  });

  test.each([
    ['a string', 'db', 'host must be an object'],
    ['needs not an array', { needs: 'db' }, 'host.needs must be an array of strings'],
    ['needs with a number', { needs: [1] }, 'host.needs must be an array of strings'],
    ['write with an empty string', { write: [''] }, 'host.write must be an array of strings'],
  ])('refuses %s', (_label, host, message) => {
    expect(() => validateHostManifest(host)).toThrow(message);
    expect(() => normalizeUnifiedPluginManifest({ ...base, host })).toThrow(message);
  });

  test('hostRefusal: none without a host block; every needs name the SDK has is accepted', () => {
    expect(hostRefusal('p', undefined, '^9.0.0')).toBeUndefined();
    expect(hostRefusal('p', { needs: ['db', 'tenant', 'events', 'settings', 'menu', 'plugins', 'documents', 'documents.learn', 'documents.bumpUsage', 'vector', 'entities', 'audit', 'llm', 'indexing'], write: ['db', 'menu', 'vector', 'indexing'] }, '^0.2.2')).toBeUndefined();
    expect(hostRefusal('p', { needs: ['documents.delete'] }, undefined)).toContain('host.documents.delete');
  });
});
