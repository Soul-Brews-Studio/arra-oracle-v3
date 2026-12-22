// #3388: a write the space-create gate refuses leaves one log line (method, path, space id, status, reason; never the
// body or a header) and is capped per caller: over the cap the answer is 429 with Retry-After until the minute ends.
// The caller is the stamped socket address, so a forged X-Forwarded-For does not get a fresh cap.
import { expect, test } from 'bun:test';
import { createRefusedWrite, REFUSED_WRITES_PER_MINUTE, type RefusedWrite } from '@/middleware/space-create-refused.ts';

const REASON = 'space "ghost-co" does not exist on this server';
const forbidden = () => Response.json({ success: false, error: REASON }, { status: 403, headers: { 'access-control-allow-origin': 'https://studio.example' } });
const post = (peer: string, extra: Record<string, string> = {}) => new Request('http://oracle.test/api/v1/learn?x=1', {
  method: 'POST', headers: { 'x-arra-peer-ip': peer, 'content-type': 'application/json', ...extra }, body: JSON.stringify({ pattern: 'the body text' }),
});
function counter(limit = 2) {
  const seen: RefusedWrite[] = [];
  let at = Date.UTC(2026, 11, 22, 5, 0, 0);
  const refused = createRefusedWrite({ limit, now: () => at, log: (entry) => seen.push(entry) });
  return { seen, refused: (request: Request) => refused(request, 'ghost-co', REASON, forbidden), wait: (ms: number) => { at += ms; } };
}

test('one line per refusal: method, path, space, status, reason and nothing of the body or headers', () => {
  const { seen, refused } = counter();
  expect(refused(post('100.64.0.9', { authorization: 'Bearer not-for-the-log' })).status).toBe(403);
  expect(seen).toEqual([{ event: 'space_create_refused', method: 'POST', path: '/api/v1/learn', space: 'ghost-co', status: 403, reason: REASON, timestamp: '2026-12-22T05:00:00.000Z' }]);
  expect(JSON.stringify(seen)).not.toContain('the body text');
  expect(JSON.stringify(seen)).not.toContain('not-for-the-log');
});

test('over the cap the answer is 429 with Retry-After and the refusal headers, and it is logged as 429', async () => {
  const { seen, refused } = counter(2);
  expect([refused(post('100.64.0.9')).status, refused(post('100.64.0.9')).status]).toEqual([403, 403]);
  const third = refused(post('100.64.0.9'));
  expect(third.status).toBe(429);
  expect(third.headers.get('retry-after')).toBe('60');
  expect(third.headers.get('access-control-allow-origin')).toBe('https://studio.example');
  expect(await third.json()).toEqual({ success: false, error: 'rate_limit_exceeded', code: 429, details: { limit: 2, windowMs: 60_000, retryAfterSeconds: 60 } });
  expect(seen.map((entry) => entry.status)).toEqual([403, 403, 429]);
});

test('the cap is per socket address: another caller is not slowed, a forged forwarded address gets no fresh cap', () => {
  const { refused } = counter(1);
  expect(refused(post('100.64.0.9')).status).toBe(403);
  expect(refused(post('100.64.0.9', { 'x-forwarded-for': '203.0.113.7', 'cf-connecting-ip': '203.0.113.8' })).status).toBe(429);
  expect(refused(post('100.64.0.10')).status).toBe(403);
});

test('the cap ends with the minute', () => {
  const { refused, wait } = counter(1);
  expect([refused(post('100.64.0.9')).status, refused(post('100.64.0.9')).status]).toEqual([403, 429]);
  wait(60_000);
  expect(refused(post('100.64.0.9')).status).toBe(403);
});

test('a path or space id with odd bytes is logged printable and short', () => {
  const { seen } = counter();
  const refused = createRefusedWrite({ log: (entry) => seen.push(entry) });
  refused(new Request(`http://oracle.test/${'a'.repeat(400)}`, { method: 'POST' }), 'gh\nost\u001b[31m', REASON, forbidden);
  expect(seen[0].space).toBe('gh?ost?[31m');
  expect(seen[0].path.length).toBe(200);
});

test('the server cap is 60 refusals a minute', () => expect(REFUSED_WRITES_PER_MINUTE).toBe(60));
