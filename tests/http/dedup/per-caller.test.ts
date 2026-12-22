// Two requests share an answer only when the server cannot tell them apart: every header is part of the key (#3388).
import { describe, expect, test } from 'bun:test';
import { createRequestDedupFetch, requestDedupKey } from '@/middleware/dedup.ts';

const get = (headers: Record<string, string> = {}) => new Request('http://local/slow?item=1', { headers });

/** A handler that holds every request until released, counts its runs and answers with the caller's own login. */
function held() {
  let release!: () => void;
  const open = new Promise<void>((resolve) => { release = resolve; });
  const state = { runs: 0 };
  const serve = createRequestDedupFetch(async (request) => {
    state.runs += 1;
    await open;
    return Response.json({ login: request.headers.get('tailscale-user-login') });
  });
  return { serve, state, release };
}

const GATE_HEADERS = ['tailscale-user-login', 'tailscale-user-name', 'x-arra-peer-ip', 'host', 'origin', 'sec-fetch-site',
  'x-forwarded-for', 'x-forwarded-host', 'forwarded', 'cf-connecting-ip', 'cf-ray', 'x-a-header-no-gate-reads-yet'];

describe('the dedup key is per caller', () => {
  test.each(GATE_HEADERS)('requests that differ only in %s do not share a key', (name) => {
    expect(requestDedupKey(get({ [name]: 'one' }))).not.toBe(requestDedupKey(get({ [name]: 'two' })));
    expect(requestDedupKey(get({ [name]: 'one' }))).not.toBe(requestDedupKey(get()));
  });

  test('the same headers in another order and another case are one key', () => {
    const a = requestDedupKey(get({ Accept: 'application/json', 'X-Oracle-Tenant': 'acme' }));
    const b = requestDedupKey(get({ 'x-oracle-tenant': 'acme', accept: 'application/json' }));
    expect(a).toBe(b);
  });

  test('two logins asking the same URL at the same moment each get their own answer', async () => {
    const { serve, state, release } = held();
    const boss = serve(get({ 'tailscale-user-login': 'boss@acme.test', 'x-arra-peer-ip': '127.0.0.1' }));
    const eve = serve(get({ 'tailscale-user-login': 'eve@acme.test', 'x-arra-peer-ip': '127.0.0.1' }));
    const nobody = serve(get({ 'x-arra-peer-ip': '127.0.0.1' }));
    await Bun.sleep(5);
    release();
    const [b, e, n] = await Promise.all([boss, eve, nobody].map(async (r) => (await (await r).json()) as { login: string | null }));
    expect(state.runs).toBe(3);
    expect([b.login, e.login, n.login]).toEqual(['boss@acme.test', 'eve@acme.test', null]);
  });

  test('the same login from another peer address gets its own answer', async () => {
    const { serve, state, release } = held();
    const relay = serve(get({ 'tailscale-user-login': 'boss@acme.test', 'x-arra-peer-ip': '127.0.0.1' }));
    const direct = serve(get({ 'tailscale-user-login': 'boss@acme.test', 'x-arra-peer-ip': '100.64.0.9' }));
    await Bun.sleep(5);
    release();
    await Promise.all([relay, direct]);
    expect(state.runs).toBe(2);
  });

  test('one caller repeating the same request still shares one run', async () => {
    const { serve, state, release } = held();
    const headers = { 'tailscale-user-login': 'boss@acme.test', 'x-arra-peer-ip': '127.0.0.1', accept: 'application/json' };
    const both = [serve(get(headers)), serve(get(headers))];
    await Bun.sleep(5);
    release();
    await Promise.all(both);
    expect(state.runs).toBe(1);
  });
});
