import { expect, test } from 'bun:test';
import { activeVectorProxyManifest } from '@/vector/proxy-manifest.ts';
import { generateDefaultConfig } from '@/vector/config.ts';

test('active vector proxy manifest uses config entries when present', () => {
  const proxy = [{ path: '/api/custom-vector', targetEnv: 'CUSTOM_VECTOR_URL' }];

  expect(activeVectorProxyManifest({ ...generateDefaultConfig(), proxy })).toEqual(proxy);
});
