// The SDK says plainly that host.db raw SQL is not tenant-scoped and sees private spaces (#3388), where a plugin author reads it.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('docs/sdk/plugin-sdk.d.ts documents private spaces and tenant_id on HostDb', () => {
  const dts = readFileSync(join(import.meta.dir, '../../../docs/sdk/plugin-sdk.d.ts'), 'utf-8');
  const doc = dts.slice(0, dts.indexOf('export interface HostDb'));
  const note = doc.slice(doc.lastIndexOf('/**'));
  expect(note).toContain('NOT tenant-scoped');
  expect(note).toContain('private space');
  expect(note).toContain('tenant_id');
  expect(note).toContain('host.tenant.where');
});
