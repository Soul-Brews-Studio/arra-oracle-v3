// tool.said_by is "required" or "optional", nothing else (#3432).
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { toolSetErrors } from '@/tiers/tools.ts';
import type { Tier } from '@/tiers/types.ts';

const set = (tool: unknown, taken?: Set<string>) => {
  const before = defaultTiers();
  const next = before.map((t) => (t.key === 'retro' ? { ...t, tool: tool as Tier['tool'] } : t));
  return toolSetErrors(next, before, ...(taken ? [taken] : []));
};

test('another value is refused at set time', () => {
  for (const said_by of ['no', '', false]) expect(set({ verb: 'decide', description: 'x', said_by })).toEqual(['tier "retro": tool.said_by must be "required" or "optional"']);
  for (const said_by of ['required', 'optional']) expect(set({ verb: 'decide', description: 'x', said_by })).toEqual([]);
});
