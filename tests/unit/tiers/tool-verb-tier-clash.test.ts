// Two tiers may not share a verb (#3432).
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { toolSetErrors } from '@/tiers/tools.ts';
import type { Tier } from '@/tiers/types.ts';

const set = (tool: unknown, taken?: Set<string>) => {
  const before = defaultTiers();
  const next = before.map((t) => (t.key === 'retro' ? { ...t, tool: tool as Tier['tool'] } : t));
  return toolSetErrors(next, before, ...(taken ? [taken] : []));
};

test('refused with the tier that has it', () => {
  expect(set({ verb: 'remember', description: 'x' })).toEqual(['tier "retro": tool.verb "remember" is already the tool of tier "memory"']);
});
