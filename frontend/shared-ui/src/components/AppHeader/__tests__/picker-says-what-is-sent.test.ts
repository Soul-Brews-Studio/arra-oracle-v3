/** The chip and the ticked row are drawn from what the next request carries, whatever the server's lists answered. */
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SpaceInfo } from '../space-options';
import { ORGS } from './space-kit';

const kept = new Map<string, string>([['arra-server-keys', 'done']]);
const hears = new Map<string, Array<(e: { key: string }) => void>>();
let reloads = 0;
let sent: { tenant: string | null; space: string | null };
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
let stand = '';
g.sessionStorage = { getItem: () => null, setItem: (_: string, v: string) => { stand = v; }, removeItem: () => {} };
const page = 'http://localhost:47778';
g.window = {
  location: { reload: () => { reloads += 1; }, href: `${page}/`, origin: page, protocol: 'http:', hostname: 'localhost', port: '47778', search: '' },
  dispatchEvent: () => true, removeEventListener: () => {},
  addEventListener: (type: string, fn: (e: { key: string }) => void) => { hears.set(type, [...(hears.get(type) ?? []), fn]); },
  fetch: async (url: string, init?: RequestInit) => {
    sent = { tenant: new Headers(init?.headers).get('X-Oracle-Tenant'), space: new URL(url, page).searchParams.get('space') };
    return Response.json({});
  },
};
const space = await import('../../../space');
const { pickSpace } = await import('../use-spaces');
const { SpacePicker } = await import('../SpaceSwitcher');
const { currentSpaceId } = await import('../space-options');

const SELF: SpaceInfo = { id: 'self', label: 'This machine', docs: 3, role: 'self' };
const HUB: SpaceInfo = { id: 'hub:cedar', label: 'cedar', docs: 2, role: 'joined' };
const DEFAULT: SpaceInfo = { id: 'tenant:', label: 'Default space', docs: NaN, role: 'self' };
const choose = (tenant: string, chosen: string) => { space.setTenant(tenant); space.setSpace(chosen); };
const carried = () => {
  void (g.window as { fetch: (url: string) => Promise<Response> }).fetch(`/api/list?q=tea${space.spaceParam()}`);
  return sent;
};
const chip = (own: SpaceInfo[], listed: boolean, orgs: SpaceInfo[]) => {
  const html = renderToStaticMarkup(createElement(SpacePicker, { spaces: own, oracles: orgs, listed, currentId: currentSpaceId(space.getTenant(), space.getSpace()), wrap: false }));
  return /aria-label="Space: ([^"]*)"/.exec(html)?.[1];
};

test('whatever the lists answered, the chip names what a request carries', () => {
  const lists: Array<[SpaceInfo[], boolean]> = [[[DEFAULT], false], [[SELF, HUB], true], [[SELF], true]];
  const acme = ORGS[0]!;
  const choices: Array<[string, string, string]> = [['', 'all', 'Default space'], ['*', 'all', 'Everything'], [acme.id.slice(7), 'all', ''], ['', 'hub:cedar', 'cedar'], ['', 'hub:gone', 'gone'], ['willow', 'all', 'willow']];
  for (const [own, listed] of lists) for (const orgs of [[], ORGS]) for (const [tenant, chosen, name] of choices) {
    choose(tenant, chosen);
    expect(carried()).toEqual({ tenant: tenant || null, space: chosen === 'all' ? null : chosen });
    const alone = own[0] === SELF && own.length === 1 && !orgs.length && !tenant && chosen === 'all'; // one space: its own name
    const want = alone ? 'This machine' : name || (orgs.length ? acme.label : acme.id.slice(7));
    expect([own.length, listed, orgs.length, tenant, chosen, chip(own, listed, orgs)]).toEqual([own.length, listed, orgs.length, tenant, chosen, want]);
  }
});

test('a row loads the page unless it stands there already; the choice is kept either way, also over one of another tab', () => {
  const rows: Array<[string, string, string]> = [['all', '*', 'all'], ['tenant:', '', 'all'], ['tenant:willow', 'willow', 'all'], ['hub:cedar', '', 'hub:cedar'], ['self', '', 'self']];
  for (const [id, tenant, chosen] of rows) for (const before of [['', 'all'], ['*', 'all'], ['willow', 'all'], ['willow', 'hub:cedar'], ['', 'hub:cedar'], ['', 'self']] as const) {
    choose(...before);
    for (const name of ['tenant', 'space']) kept.set(`arra-${name}@${page}`, 'acme'); // another tab
    reloads = 0;
    stand = 'where a load that has begun would come up';
    const begun = stand;
    pickSpace(id);
    const there = before[0] === tenant && before[1] === chosen;
    expect([id, before, space.getTenant(), space.getSpace(), reloads]).toEqual([id, before, tenant, chosen, there ? 0 : 1]);
    expect([kept.get(`arra-tenant@${page}`) ?? '', kept.get(`arra-space@${page}`) ?? 'all']).toEqual([tenant, chosen]);
    expect(stand).toBe(there ? begun : [page, chosen === 'all' ? '' : chosen, tenant].join('\n')); // the press counts, not that load
  }
});

test('a choice made in another tab is neither on the chip nor in the requests of this page', () => {
  choose('', 'all');
  const seen: string[] = [];
  space.onSpaceChange(() => seen.push(currentSpaceId(space.getTenant(), space.getSpace())));
  kept.set(`arra-tenant@${page}`, 'acme');
  for (const fn of hears.get('storage') ?? []) fn({ key: `arra-tenant@${page}` });
  expect([seen, currentSpaceId(space.getTenant(), space.getSpace()), carried().tenant]).toEqual([[], 'tenant:', null]);
});
