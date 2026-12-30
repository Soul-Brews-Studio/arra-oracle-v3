import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('adopt is there only when named: `traces.adopt`', () => {
  expect(typeof env.traces(['traces.adopt']).adopt).toBe('function');
  expect(env.traces(['traces.adopt']).put).toBeUndefined();
  expect(env.traces(['traces', 'traces.adopt']).adopt).toBeDefined();
});
