// A plugin's page runs in Studio's own origin, so every place that installs one says how far it is trusted.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { pluginInstallToolDef } from '@/tools/plugins.ts';

const text = (path: string) => readFileSync(path, 'utf8');

test('the docs, the tool, the command line and Studio say it', () => {
  expect(text('docs/admin-trust.md')).toContain("An installed plugin's page is trusted like Studio.");
  expect(pluginInstallToolDef.description).toContain('its page is trusted like Studio itself');
  for (const path of ['cli/src/commands/plugins-install.ts', 'cli/src/plugins/plugin/index.ts']) expect(text(path)).toMatch(/page is trusted like Studio itself: install only what you trust/);
  expect(JSON.parse(text('frontend/src/locales/en.json'))['plugins.available.trust']).toContain('its page is trusted like Studio itself');
  expect(text('frontend/src/components/plugins/AvailablePlugins.tsx')).toMatch(/admin && [^\n]*t\('plugins\.available\.trust'\)/);
});
