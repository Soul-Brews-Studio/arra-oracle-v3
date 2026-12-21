import { expect, test } from 'bun:test';
import { sessionAbout } from '@tools/relic-to-traces/about.ts';

test('a team-agent session with no human ask is named by its first line that says something', () => {
  expect(sessionAbout([
    { role: 'assistant', text: 'I have all the data needed. Now I will send the verdict.' },
    { role: 'assistant', text: '**#1275 Epic Audit — Verdict: HOLD**\n\nAll 3 PRs are merged' },
  ])).toEqual({ text: '[agent] #1275 Epic Audit — Verdict: HOLD', from: 'agent' });
  expect(sessionAbout([{ role: 'assistant', text: 'Let me check.' }])).toBeNull();
});
