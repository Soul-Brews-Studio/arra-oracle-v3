// A fresh install has the memory tier with its tool (#3432).
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { loadTiers } from '@/tiers/store.ts';

test('the default list, which a server with nothing saved uses, has tier memory and its tool', () => {
  for (const tiers of [defaultTiers(), loadTiers(() => null)]) {
    const memory = tiers.find((t) => t.key === 'memory');
    expect(memory).toMatchObject({ label: 'Memory', search: 'boost', fade: 'never', enabled: true, agents_only: false, from: [], tool: { verb: 'remember' } });
    expect(memory!.tool!.said_by).toBeUndefined(); // required
  }
});
