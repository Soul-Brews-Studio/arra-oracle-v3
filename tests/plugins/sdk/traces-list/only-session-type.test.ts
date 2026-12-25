import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('a trace that is not a session trace never appears, even with mine:false', async () => {
  env.seed({ sessionId: 'g1', query: 'general', type: 'general', by: 'plugin:relic' });
  env.seed({ sessionId: 'g2', query: 'session', by: 'plugin:relic' });
  const out = await env.traces().list!({ mine: false });
  expect(out.traces.map((r) => r.sessionId)).toEqual(['g2']);
  expect(out.traces[0]).toMatchObject({ createdBy: 'plugin:relic', query: 'session', fileCount: 0 });
});
