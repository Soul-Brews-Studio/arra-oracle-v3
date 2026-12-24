import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('`traces.list` alone gives list only', () => {
  const t = env.traces(['traces.list']);
  expect([typeof t.put, typeof t.list, typeof t.adopt]).toEqual(['undefined', 'function', 'undefined']);
});
