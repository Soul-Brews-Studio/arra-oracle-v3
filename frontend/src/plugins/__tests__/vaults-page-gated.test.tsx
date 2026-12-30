// The /vaults page opens behind its own plugin's gate (vault-scanner), not ungated in App.tsx.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = readFileSync(join(import.meta.dir, '..', 'pages.tsx'), 'utf8');

test('vaults names the vault-scanner plugin', () => {
  expect(source.match(/plugin: '([a-z-]+)', path: 'vaults',/)?.[1]).toBe('vault-scanner');
});

test('App.tsx does not route it ungated', () => {
  expect(readFileSync(join(import.meta.dir, '..', '..', 'App.tsx'), 'utf8')).not.toContain('path="vaults"');
});
