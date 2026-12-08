/** docs/sdk/plugin-sdk.d.ts is generated; it must match what the generator makes from the types and the version. */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { DTS_PATH, generate } from '../../../scripts/gen-plugin-sdk.ts';
import { SDK_VERSION } from '@/plugins/sdk/version.ts';

describe('plugin-sdk.d.ts', () => {
  test('is up to date (run: bun scripts/gen-plugin-sdk.ts)', () => {
    expect(readFileSync(DTS_PATH, 'utf-8')).toBe(generate());
  });

  test('carries the version, and imports nothing from core (a plugin repo never imports @/...)', () => {
    const text = readFileSync(DTS_PATH, 'utf-8');
    expect(text).toContain(`SDK_VERSION: '${SDK_VERSION}'`);
    expect(text).not.toMatch(/from ['"]@\//);
    expect(text).not.toMatch(/^import /m);
    expect(text.split('\n').length).toBeLessThanOrEqual(250);
  });
});
