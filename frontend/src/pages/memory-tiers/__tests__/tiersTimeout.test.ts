import { afterEach, expect, test } from 'bun:test';
import { TierTimeoutError, tiersClient } from '../../../api/tiers';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** A server that never answers: fetch fails the way AbortSignal.timeout makes it fail, and records the signal it got. */
function hang() {
  const signals: Array<AbortSignal | null | undefined> = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    signals.push(init?.signal);
    if (init?.signal) throw new DOMException('The operation timed out.', 'TimeoutError');
    return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return signals;
}

test('a read that does not answer becomes a TierTimeoutError (the page shows it with Try again)', async () => {
  const signals = hang();
  const err = await tiersClient.docs('learning').catch((e) => e);
  expect(err).toBeInstanceOf(TierTimeoutError);
  expect((err as TierTimeoutError).seconds).toBe(20);
  expect(signals[0]).toBeInstanceOf(AbortSignal);
});

test('a write gets no timeout: a slow move may still land and must not be reported as failed', async () => {
  const signals = hang();
  await tiersClient.move('ψ/memory/learnings/a.md', 'archive').catch(() => undefined);
  expect(signals[0]).toBeUndefined();
});
