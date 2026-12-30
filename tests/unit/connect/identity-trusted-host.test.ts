/** #3388: the Tailscale identity headers count only when Host is one the tailscale serve relay or this machine carries. */
import { describe, expect, test } from 'bun:test';
import { PEER_IP_HEADER } from '@/arra/net.ts';
import { tailscaleIdentity } from '@/connect/identity.ts';
import { hostNameOf, isIdentityHostTrusted } from '@/connect/trusted-host.ts';

const who = (host: string | null, env: Record<string, string | undefined> = {}) => {
  const headers = new Headers({ [PEER_IP_HEADER]: '127.0.0.1', 'tailscale-user-login': 'boss@acme.test' });
  if (host !== null) headers.set('host', host);
  return tailscaleIdentity(headers, env)?.login ?? null;
};

describe('tailscaleIdentity and the Host header', () => {
  test('a foreign Host carries no identity', () => {
    for (const host of ['evil.example', 'evil.example:47778', 'ts.net', 'box.ts.net.evil.example', 'evil-ts.net', 'localhost.evil.example',
      '127.0.0.1.nip.io', '0.0.0.0:47778', '192.168.1.20', '100.63.255.255', '100.128.0.1', '8.8.8.8', '[fd7b:115c:a1e0::1]', '[2001:db8::1]']) {
      expect([host, who(host)]).toEqual([host, null]);
    }
  });
  test('a Host that is not a plain host[:port] carries no identity', () => {
    for (const host of ['localhost@evil.example', 'evil.example/.ts.net', 'evil.example#.ts.net', 'evil.example\\.ts.net', 'a b.ts.net']) {
      expect([host, who(host)]).toEqual([host, null]);
    }
  });
  test('the relay names and addresses keep the identity', () => {
    for (const host of ['box.tail1234.ts.net', 'BOX.Tail1234.TS.NET:443', 'box.tail1234.ts.net.', '100.64.0.1', '100.127.255.254:8443',
      '[fd7a:115c:a1e0::53]', '[fd7a:115c:a1e0:ab12::1]:443', 'localhost:47778', '127.0.0.1:47778', '[::1]:47778']) {
      expect([host, who(host)]).toEqual([host, 'boss@acme.test']);
    }
  });
  test('no Host at all (an in-process call) keeps the identity', () => {
    expect(who(null)).toBe('boss@acme.test');
    expect(isIdentityHostTrusted(new Headers(), {})).toBe(true);
  });
  test('a Host that is present but empty or blank carries no identity', () => {
    for (const host of ['', ' ', '\t', '   ']) {
      const headers = new Headers({ [PEER_IP_HEADER]: '127.0.0.1', 'tailscale-user-login': 'boss@acme.test' });
      headers.set('host', host);
      expect(headers.get('host')).toBe('');
      expect([host, isIdentityHostTrusted(headers, {})]).toEqual([host, false]);
      expect([host, tailscaleIdentity(headers, {})]).toEqual([host, null]);
    }
  });
  test('ARRA_TRUSTED_HOSTS adds exact host names, and nothing else', () => {
    const env = { ARRA_TRUSTED_HOSTS: ' box , Oracle.Example.com ' };
    expect(who('box', env)).toBe('boss@acme.test');
    expect(who('oracle.example.com:8443', env)).toBe('boss@acme.test');
    expect(who('sub.oracle.example.com', env)).toBeNull();
    expect(who('box')).toBeNull();
  });
  test('hostNameOf drops the port, the brackets and the trailing dot', () => {
    expect(hostNameOf('Box.TS.net.:443')).toBe('box.ts.net');
    expect(hostNameOf('[FD7A:115C:A1E0::1]:443')).toBe('fd7a:115c:a1e0::1');
    expect(hostNameOf('a@b')).toBeNull();
    expect(isIdentityHostTrusted(new Headers({ host: 'evil.example' }), {})).toBe(false);
  });
});
