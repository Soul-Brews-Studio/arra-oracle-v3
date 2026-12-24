// A Cloudflare tunnel also connects from loopback and passes client headers through: a request that carries its marks never has a Tailscale identity.
import { expect, test } from 'bun:test';
import { tailscaleIdentity } from '@/connect/identity.ts';
import { asLogin } from '@tests/connect/kit';

test('cf-connecting-ip or cf-ray on the request: anonymous', () => {
  for (const mark of ['cf-connecting-ip', 'cf-ray']) {
    expect(tailscaleIdentity(new Headers({ ...asLogin('ann@acme.test'), [mark]: 'x' }), {})).toBeNull();
  }
  expect(tailscaleIdentity(new Headers(asLogin('ann@acme.test')), {})?.login).toBe('ann@acme.test');
});
