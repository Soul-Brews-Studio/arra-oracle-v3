// A saved tier list is never rewritten to add a tool (#3432).
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { loadTiers } from '@/tiers/store.ts';

test('a list saved without memory is read as it is', () => {
  const saved = JSON.stringify(defaultTiers().filter((t) => t.key !== 'memory'));
  expect(loadTiers(() => saved).map((t) => t.key)).not.toContain('memory');
  expect(loadTiers(() => saved).some((t) => t.tool)).toBe(false);
});
