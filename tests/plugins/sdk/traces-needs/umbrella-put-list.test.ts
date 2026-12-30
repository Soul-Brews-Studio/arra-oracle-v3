import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('the umbrella need `traces` gives put and list, and never adopt', () => {
  const t = env.traces(['traces']);
  expect([typeof t.put, typeof t.list, typeof t.adopt]).toEqual(['function', 'function', 'undefined']);
});
