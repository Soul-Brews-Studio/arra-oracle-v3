import { describe, expect, test } from 'bun:test';
import { envelopeError, readJsonBody, unwrapEnvelope } from '../envelope';

describe('v1 envelope', () => {
  test('unwraps { success, data } and passes bare bodies through', () => {
    expect(unwrapEnvelope({ success: true, data: { a: 1 }, a: 1 })).toEqual({ a: 1 });
    expect(unwrapEnvelope({ uptime: 3 })).toEqual({ uptime: 3 });
    expect(unwrapEnvelope([1, 2])).toEqual([1, 2]);
  });

  test('finds error text at the top level or inside data', () => {
    expect(envelopeError({ success: false, error: 'Request failed' })).toBe('Request failed');
    expect(envelopeError({ data: { message: 'nested failure' } })).toBe('nested failure');
    expect(envelopeError(['not', 'an', 'error'])).toBe('');
  });

  test('empty body is {}; bad JSON names the path', async () => {
    expect(await readJsonBody(new Response(''), '/x')).toEqual({});
    await expect(readJsonBody(new Response('{bad'), '/api/v1/export/app/collections'))
      .rejects.toThrow('/api/v1/export/app/collections returned invalid JSON');
  });
});
