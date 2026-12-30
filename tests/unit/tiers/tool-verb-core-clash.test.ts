// A tier may not take a core tool's name (#3432).
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { toolSetErrors } from '@/tiers/tools.ts';
import type { Tier } from '@/tiers/types.ts';

const set = (tool: unknown, taken?: Set<string>) => {
  const before = defaultTiers();
  const next = before.map((t) => (t.key === 'retro' ? { ...t, tool: tool as Tier['tool'] } : t));
  return toolSetErrors(next, before, ...(taken ? [taken] : []));
};

test('refused with the reason', () => {
  for (const verb of ['learn', 'search', 'tier_set']) {
    expect(set({ verb, description: 'x' })).toEqual([`tier "retro": tool.verb "${verb}" would make oracle_${verb}, which is already a core or plugin tool`]);
  }
});
