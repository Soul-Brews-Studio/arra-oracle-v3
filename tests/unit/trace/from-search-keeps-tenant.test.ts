// searchHitsToFiles keeps the space a hit came from (set by a search under "Everything", #3299).
import { expect, test } from 'bun:test';
import { searchHitsToFiles } from '@/trace/from-search.ts';
import { hit } from './_hits.ts';

test('tenant rides on the found file when the hit has one', () => {
  const [withTenant, without] = searchHitsToFiles([hit('a', { tenant: 'neo' }), hit('b')]);
  expect(withTenant.tenant).toBe('neo');
  expect('tenant' in without).toBe(false);
});
