import { expect, test } from 'bun:test';
import { firstRealAsk } from '@tools/relic-to-traces/about.ts';

test('the first real ask skips chores, broadcasts, polls and one-word turns', () => {
  const user = (text: string) => ({ role: 'user', text });
  expect(firstRealAsk([
    user('/model sonnet'), user('/recap --deep'), user('<<autonomous-loop-dynamic>>'), user('pwd'), user('ok cool!'),
    user('[broadcast from tee-oracle] [mba:tee] 📣 Thread IDs update'), user('[m5:volt] ⚡ [m5:volt] BROADCAST — Discord plugin'),
    user('Poll TaskList for #1'), user('You have 239 unread messages in inbox.'), { role: 'assistant', text: 'sure' },
    user('  can you /trace --deep about oracle cli\n i want arra-oracle-cli'),
  ])).toBe('can you /trace --deep about oracle cli i want arra-oracle-cli');
  expect(firstRealAsk([user('ทำ trace ให้สมบูรณ์')])).toBe('ทำ trace ให้สมบูรณ์');
});
