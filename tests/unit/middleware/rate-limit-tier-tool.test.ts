// A tier's tool saves a note, so it shares the POST /api/learn limit (#3432): no second budget, whatever the verb.
import { expect, test } from 'bun:test';
import { createRateLimitCheck } from '@/middleware/rate-limiter.ts';

test('learn and every tier tool count into one bucket', () => {
  const check = createRateLimitCheck({ now: () => 1 });
  const hit = (path: string) => check(new Request(`http://local${path}`, { method: 'POST' }));
  for (let i = 0; i < 5; i += 1) hit('/api/learn');
  for (let i = 0; i < 5; i += 1) expect(hit(i % 2 ? '/api/v1/tiers/tool/decide' : '/api/tiers/tool/remember')?.limited).toBe(false);
  expect(hit('/api/tiers/tool/remember')?.limited).toBe(true);
  expect(hit('/api/learn')?.limited).toBe(true);
  expect(hit('/api/tiers/move')).toBeUndefined();
});
