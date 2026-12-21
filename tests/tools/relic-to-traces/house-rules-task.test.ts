import { expect, test } from 'bun:test';
import { firstRealAsk } from '@tools/relic-to-traces/about.ts';

test('a pasted house-rules worker prompt is named by its # Task: line', () => {
  const prompt = '# House rules (ARRA Oracle v3, sidebar mode wave)\nYou are a worker on Soul-Brews-Studio/arra-oracle-v3.\n'
    + 'x'.repeat(2000) + '\n\n# Task: LogCard and dark-only colours follow the light theme (card #3197)\nDo it.';
  expect(firstRealAsk([{ role: 'user', text: prompt }])).toBe('LogCard and dark-only colours follow the light theme (card #3197)');
  expect(firstRealAsk([{ role: 'user', text: '# House rules\nno task here' }])).toBeNull();
});
