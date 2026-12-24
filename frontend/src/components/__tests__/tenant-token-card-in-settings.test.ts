// #3328: the Settings page draws the tenant token card.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('Settings.tsx draws <TenantTokenCard />', () => {
  expect(readFileSync(join(import.meta.dir, '..', '..', 'pages', 'Settings.tsx'), 'utf8')).toContain('<TenantTokenCard />');
});
