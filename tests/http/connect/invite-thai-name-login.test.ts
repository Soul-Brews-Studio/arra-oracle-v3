// A Thai name keeps its vowels and tone marks in the invite login (NSM demo, 22 Dec 2026: "เสี่ยว" came out as "เส-ยว").
import { beforeEach, expect, test } from 'bun:test';
import { LOOPBACK, asMaster, call, connect, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('เสี่ยว and คุณใหญ่ keep every mark in their login', async () => {
  for (const name of ['เสี่ยว', 'คุณใหญ่']) {
    const made = (await call(connect(), 'POST', '/api/connect/invites', { headers: asMaster(), body: {} })).body;
    const used = await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: made.code, name } });
    expect(used.status).toBe(200);
    expect(used.body.login).toMatch(new RegExp(`^invite:${name}-[0-9a-f]{4}$`));
  }
});
