// Verb and description rules (#3432).
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { toolSetErrors } from '@/tiers/tools.ts';
import type { Tier } from '@/tiers/types.ts';

const set = (tool: unknown, taken?: Set<string>) => {
  const before = defaultTiers();
  const next = before.map((t) => (t.key === 'retro' ? { ...t, tool: tool as Tier['tool'] } : t));
  return toolSetErrors(next, before, ...(taken ? [taken] : []));
};

test('verbs match ^[a-z][a-z0-9_]{1,30}$; the description is capped plain text', () => {
  for (const verb of ['a', 'Decide', '1st', 'two words', 'a-b', 'x'.repeat(32), '']) expect([verb, set({ verb, description: 'x' })[0]]).toEqual([verb, expect.stringContaining('tool.verb must match')]);
  for (const verb of ['ab', 'decide_2', 'x'.repeat(31)]) expect([verb, set({ verb, description: 'x' })]).toEqual([verb, []]);
  for (const description of [undefined, ' ', 'x'.repeat(501), 'bell\u0007']) expect(set({ verb: 'decide', description })[0]).toContain('tool.description');
  expect(set({ verb: 'decide', description: 'x', tier: 'dream' })[0]).toContain('tool takes verb, description, said_by only');
});
