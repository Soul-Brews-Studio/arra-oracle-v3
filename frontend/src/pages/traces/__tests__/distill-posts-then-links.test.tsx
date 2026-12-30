/**
 * #3369: Distill posts the awakening, reads the trace again, and the panel then links the learning it became
 * (distilled_to_id) to /doc/<id>.
 */
import { afterEach, expect, test } from 'bun:test';
import { draw, fakeServer, trace } from './kit';
import { distillAndReload } from '../detail';
import { DistillPanel } from '../DistillPanel';

let server: ReturnType<typeof fakeServer> | null = null;
afterEach(() => server?.restore());

test('POST distill, then GET the trace; the drawn panel opens the learning', async () => {
  server = fakeServer({
    'POST /api/traces/t1/distill': [200, { success: true, status: 'distilled', learningId: 'learning_2026-12-22_x' }],
    'GET /api/traces/t1': [200, trace('t1', { status: 'distilled', awakening: 'it taught x', distilledToId: 'learning_2026-12-22_x', distilledAt: 1 })],
  });
  const r = await distillAndReload(trace('t1'), 'it taught x', true);
  expect(server.asked.map((a) => `${a.method} ${a.path}`)).toEqual(['POST /api/traces/t1/distill', 'GET /api/traces/t1']);
  expect(server.asked[0].body).toEqual({ awakening: 'it taught x', promoteToLearning: true });
  if (!r.ok) throw new Error(r.message);
  const html = draw(<DistillPanel trace={r.data} onDistill={() => {}} />);
  expect(html).toContain('data-learning-link="learning_2026-12-22_x"');
  expect(html).toContain('href="/doc/learning_2026-12-22_x"');
  expect(html).not.toContain('data-distill-panel');
});

test('when the re-read fails, the POST answer is applied to the trace already drawn', async () => {
  server = fakeServer({ 'POST /api/traces/t2/distill': [200, { learningId: 'learning_2026-12-22_y' }] });
  const r = await distillAndReload(trace('t2'), 'y', true);
  expect(r.ok && r.data.status).toBe('distilled');
  expect(r.ok && r.data.distilledToId).toBe('learning_2026-12-22_y');
});

test('a refused distill is { ok: false } with the server words', async () => {
  server = fakeServer({ 'POST /api/traces/t3/distill': [409, { error: 'already distilled' }] });
  expect(await distillAndReload(trace('t3'), 'z', true)).toEqual({ ok: false, status: 409, message: 'already distilled' });
});
