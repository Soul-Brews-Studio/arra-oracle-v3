import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('list under an all-spaces request throws', async () => {
  env.seed({ sessionId: 'x', by: 'plugin:relic', tenant: 'a' });
  await expect(env.allSpaces(() => env.traces().list!({ mine: false }))).rejects.toThrow('refused under an all-spaces request');
});
