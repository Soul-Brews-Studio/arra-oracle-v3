import { describe, expect, test } from 'bun:test';
import { readApiJson, unwrapEnvelope } from '../envelope';

describe('the /api/v1 envelope helpers (Fleet Log, Dig and Learn read through them)', () => {
  test('unwrapEnvelope prefers data and passes bare bodies through', () => {
    expect(unwrapEnvelope({ success: true, data: { threads: [] }, threads: [1] })).toEqual({ threads: [] });
    expect(unwrapEnvelope({ threads: [] })).toEqual({ threads: [] });
    expect(unwrapEnvelope({ success: true, data: null, rows: [1] })).toEqual({ success: true, data: null, rows: [1] });
  });

  test('readApiJson surfaces the server error with path and status', async () => {
    const bad = new Response(JSON.stringify({ error: 'Invalid status' }), { status: 400 });
    await expect(readApiJson(bad, '/api/threads')).rejects.toThrow('/api/threads returned 400: Invalid status');
    const ok = new Response(JSON.stringify({ success: true, data: { total: 2 } }), { status: 200 });
    await expect(readApiJson(ok, '/api/threads')).resolves.toEqual({ total: 2 });
  });

  test('readApiJson says so when the body is not JSON, and reads an empty body as {}', async () => {
    await expect(readApiJson(new Response('<html>', { status: 502 }), '/api/x')).rejects.toThrow('/api/x returned 502: not JSON');
    await expect(readApiJson(new Response('', { status: 200 }), '/api/x')).resolves.toEqual({});
  });
});
