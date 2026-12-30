// An earlier build stored a space's name as it was typed. `Cedar` in the row is the space `cedar`: for its own request, and for the vector's stamp.
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { newHost, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();

test('its own space reads it, and a claimed one gets the stamp in the one spelling', async () => {
  kit.note('c1', 'Cedar'); kit.job('jc', 'c1');
  expect(await runWithTenant('cedar', () => newHost().indexing!.docText('c1'))).toBe('words of c1');
  await workBatch(newHost());
  expect(kit.row('jc').status).toBe('done');
  expect(kit.stored.get('c1')?.metadata.tenant_id).toBe('cedar');
});
