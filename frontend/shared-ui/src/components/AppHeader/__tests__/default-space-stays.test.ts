/** Where a server refuses its list of own spaces, the picker still offers its default space and says where the list is. */
import { afterAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ORGS } from './space-kit';
import { buildSpaceOptions, currentSpaceId } from '../space-options';
import { pickerSpaces } from '../tenant-stats';
import { SpaceMenu } from '../SpaceMenu';

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });
const answers = (spaces: Response, stats: Response) => {
  globalThis.fetch = (async (url: string) => (String(url).endsWith('/arra/spaces') ? spaces : stats)) as unknown as typeof fetch;
};
const refused = () => Response.json({ error: 'no' }, { status: 403 });

test('a refused list: the default space, with its count', async () => {
  answers(refused(), Response.json({ total: 12 }));
  expect(await pickerSpaces()).toEqual({ listed: false, spaces: [{ id: 'tenant:', label: 'Default space', docs: 12, role: 'self' }] });
});

test('a server that lists its spaces: that list', async () => {
  const spaces = [{ id: 'self', label: 'This machine', docs: 3, role: 'self' }];
  answers(Response.json({ spaces }), refused());
  expect(await pickerSpaces()).toEqual({ listed: true, spaces: spaces as never });
});

test('the default space is what is chosen with no tenant, and it is there to go back to from another one', () => {
  expect([currentSpaceId('', 'all', false), currentSpaceId('', 'hub:cedar', false), currentSpaceId('acme', 'all', false), currentSpaceId('*', 'all', false)])
    .toEqual(['tenant:', 'hub:cedar', 'tenant:acme', 'all']);
  expect([currentSpaceId('', 'all', true), currentSpaceId('', 'self', true)]).toEqual(['all', 'self']);
});

test('the list draws it without a made-up count, and the line under it', async () => {
  answers(refused(), refused());
  const { spaces } = await pickerSpaces();
  const html = renderToStaticMarkup(createElement(SpaceMenu, { options: buildSpaceOptions(spaces, ORGS, 'Everything'), currentId: 'tenant:', cursor: 0, onCursor: () => {}, onPick: () => {}, note: 'Its own list: https://box.example' }));
  expect(html).toContain('Default space');
  expect(html).not.toContain('NaN');
  expect(html).toMatch(/data-space-note[^>]*>Its own list: https:\/\/box\.example</);
});

test('a space chosen earlier that the server does not list now: it is named, marked, and the default space is another choice', async () => {
  answers(refused(), refused());
  const { spaces, listed } = await pickerSpaces();
  for (const [tenant, space, id, label] of [['', 'hub:cedar', 'hub:cedar', 'cedar'], ['willow', 'all', 'tenant:willow', 'willow'], ['', 'self', 'self', 'This machine']] as const) {
    const current = currentSpaceId(tenant, space, listed);
    const options = buildSpaceOptions(spaces, [], 'Everything', current);
    expect(options.find((o) => o.id === current)).toMatchObject({ id, label, unconfirmed: true });
    expect(options.filter((o) => o.id === 'tenant:' && o.id !== current)).toHaveLength(1);
    const html = renderToStaticMarkup(createElement(SpaceMenu, { options, currentId: current, cursor: 0, onCursor: () => {}, onPick: () => {} }));
    expect(html).toContain('not confirmed by the server');
  }
  expect(buildSpaceOptions(spaces, ORGS, 'Everything', 'tenant:acme').some((o) => o.unconfirmed)).toBe(false);
});

test('picking the default space changes what the requests carry', async () => {
  const [{ pickSpace }, { spaceParam }] = await Promise.all([import('../use-spaces'), import('../../../space')]);
  const kept = new Map([['arra-server-keys', 'done'], ['arra-space@http://localhost:47778', 'hub:cedar']]);
  const g = globalThis as Record<string, unknown>;
  const real = g.localStorage;
  let reloads = 0;
  g.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
  g.window = { dispatchEvent: () => true, location: { reload: () => { reloads += 1; } } };
  expect(spaceParam()).toBe('&space=hub%3Acedar');
  const options = buildSpaceOptions([], [], 'Everything', 'hub:cedar');
  pickSpace('tenant:', options.find((o) => o.id === 'hub:cedar'));
  expect([spaceParam(), reloads]).toEqual(['', 1]);
  g.localStorage = real;
  delete g.window;
});
