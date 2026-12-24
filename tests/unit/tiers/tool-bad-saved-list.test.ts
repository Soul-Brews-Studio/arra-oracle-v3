// A saved list with a bad or colliding verb (#3432): the list stands, that tool is not listed, with one warning.
import { expect, spyOn, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { loadTiers } from '@/tiers/store.ts';
import { tierTools } from '@/tiers/tools.ts';

test('no crash, no fallback to defaults, no shadowing', () => {
  const bad: Record<string, unknown> = { retro: { verb: 'learn', description: 'x' }, dream: { verb: 'Bad Verb', description: 'x' }, learning: 'junk', archive: { verb: 'remember', description: 'x' } };
  const saved = JSON.stringify(defaultTiers().map((t) => (t.key in bad ? { ...t, tool: bad[t.key], label: `${t.key === 'archive' ? 'Archive' : 'Mine'}` } : t)));
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  const tiers = loadTiers(() => saved);
  expect(tiers.find((t) => t.key === 'retro')!.label).toBe('Mine');
  expect(tierTools(tiers).map((t) => [t.key, t.tool.verb])).toEqual([['memory', 'remember']]);
  tierTools(tiers);
  expect(warn).toHaveBeenCalledTimes(4);
  warn.mockRestore();
});
