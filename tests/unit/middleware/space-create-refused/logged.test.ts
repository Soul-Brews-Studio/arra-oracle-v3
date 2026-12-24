// #3388: a write the space-create gate refuses leaves one log line (method, path, space id, status, reason; never the body or a header).
import { expect, test } from 'bun:test';
import { noteRef } from '@/util/log-text.ts';
import { createRefusedWrite, type RefusedWrite } from '@/middleware/space-create-refused.ts';

const REASON = 'space "ghost-co" does not exist on this server';
const forbidden = () => Response.json({ success: false, error: REASON }, { status: 403, headers: { 'access-control-allow-origin': 'https://studio.example' } });
const post = (peer: string, extra: Record<string, string> = {}) => new Request('http://oracle.test/api/v1/learn?x=1', {
  method: 'POST', headers: { 'x-arra-peer-ip': peer, 'content-type': 'application/json', ...extra }, body: JSON.stringify({ pattern: 'the body text' }),
});
function counter() {
  const seen: RefusedWrite[] = [];
  const refused = createRefusedWrite({ now: () => Date.UTC(2026, 11, 22, 5, 0, 0), log: (entry) => seen.push(entry) });
  return { seen, refused: (request: Request) => refused(request, 'ghost-co', REASON, forbidden) };
}

test('one line per refusal: method, path, space, status, reason and nothing of the body or headers', () => {
  const { seen, refused } = counter();
  expect(refused(post('100.64.0.9', { authorization: 'Bearer not-for-the-log' })).status).toBe(403);
  expect(seen).toEqual([{ event: 'space_create_refused', method: 'POST', path: '/api/v1/learn', space: 'ghost-co', status: 403, reason: REASON, timestamp: '2026-12-22T05:00:00.000Z' }]);
  expect(JSON.stringify(seen)).not.toContain('the body text');
  expect(JSON.stringify(seen)).not.toContain('not-for-the-log');
});

test('every refusal is the 403 of the gate, however many come', () => {
  const { seen, refused } = counter();
  for (let i = 0; i < 100; i += 1) expect(refused(post('100.64.0.9')).status).toBe(403);
  expect(seen).toHaveLength(100);
});

test('a path or space id with odd bytes is logged printable and short', () => {
  const { seen } = counter();
  const refused = createRefusedWrite({ log: (entry) => seen.push(entry) });
  refused(new Request(`http://oracle.test/${'a'.repeat(400)}`, { method: 'POST' }), 'gh\nost\u001b[31m', REASON, forbidden);
  expect(seen[0].space).toBe('gh?ost?[31m');
  expect(seen[0].path).toBe(`/${noteRef('a'.repeat(400))}`);
});
