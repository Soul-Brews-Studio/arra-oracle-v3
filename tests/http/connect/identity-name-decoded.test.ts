// Tailscale Q-encodes a non-ASCII display name (RFC 2047); the page shows the real name.
import { expect, test } from 'bun:test';
import { decodeHeaderName, tailscaleIdentity } from '@/connect/identity.ts';
import { asLogin } from '@tests/connect/kit';

test('=?utf-8?q?...?= is decoded, plain text is left alone', () => {
  expect(decodeHeaderName('=?utf-8?q?=E0=B8=99=E0=B8=B1=E0=B8=97?=')).toBe('นัท');
  expect(decodeHeaderName('=?UTF-8?Q?Ann_Lee?=')).toBe('Ann Lee');
  expect(decodeHeaderName('Ann Lee')).toBe('Ann Lee');
});

test('the identity carries the decoded name', () => {
  const headers = new Headers({ ...asLogin('nat@acme.test'), 'tailscale-user-name': '=?utf-8?q?=E0=B8=99=E0=B8=B1=E0=B8=97?=' });
  expect(tailscaleIdentity(headers, {})?.name).toBe('นัท');
});
