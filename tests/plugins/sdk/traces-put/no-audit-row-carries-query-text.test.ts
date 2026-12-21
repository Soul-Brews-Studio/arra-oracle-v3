import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('no audit_log row of a put carries query text or a path (the observer sees only drizzle, so this alone cannot catch interpolation)', async () => {
  const { runWithDbRequestContext } = await import('@/middleware/db-context.ts');
  const secret = 'SECRET-TITLE-123';
  await runWithDbRequestContext('req-1', () => env.traces().put!([{ sessionId: 'w1', query: secret, foundFiles: [{ path: 'SECRET-PATH.md', type: 'other' }] }]));
  await runWithDbRequestContext('req-2', () => env.traces().put!([{ sessionId: 'w1', query: `${secret} v2` }]));
  expect(env.count()).toBe(1);
  const stored = env.all<{ what: string }>('SELECT what FROM audit_log').map((r) => r.what).join('\n');
  expect(stored).not.toContain(secret);
  expect(stored).not.toContain('SECRET-PATH');
});
