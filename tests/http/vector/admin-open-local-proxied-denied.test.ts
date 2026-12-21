// tailscale serve and Funnel relay a remote caller as loopback; the forwarding headers give it away, so open local mode refuses (#3383).
import { expect, test } from 'bun:test';
import { LOOPBACK, send, write } from './admin-kit.ts';

for (const [name, header] of [['x-forwarded-for', '100.64.0.9'], ['x-forwarded-host', 'm5.ts.net'], ['forwarded', 'for=100.64.0.9;proto=https']] as const) {
  test(`a loopback write carrying ${name} is refused`, async () => {
    const res = await write({}, { ...LOOPBACK, [name]: header });
    expect([401, 403]).toContain(res.status);
  });
}

test('a loopback read carrying x-forwarded-for stays open (reads are not gated)', async () => {
  expect((await send({}, 'GET', '/api/vector/config', { ...LOOPBACK, 'x-forwarded-for': '100.64.0.9' })).status).toBeLessThan(500);
});

test('plain loopback curl with no headers still gets 2xx', async () => {
  expect((await write({}, LOOPBACK)).status).toBe(200);
  expect((await write({})).status).toBe(200);
});
