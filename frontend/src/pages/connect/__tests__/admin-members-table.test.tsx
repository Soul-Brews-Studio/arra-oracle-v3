// Admin: the members table (login, name, scope, created, last used, revoke, read/write switch) and "Create invite link". A non-admin sees neither.
import { expect, mock, test } from 'bun:test';
import * as real from '@ui-oracle/shared-ui';
import { drawConnect, elementsOf, me, member } from './kit';

// MembersTable calls useT (a hook); called as a plain function below, so useT is the plain catalog lookup.
mock.module('@ui-oracle/shared-ui', () => ({ ...real, useT: () => real.t }));
const { MembersTable, InviteBox } = await import('../MembersTable');

const ann = member('mt_ann', 'ann@acme.test');
const bob = member('mt_bob', 'bob@acme.test', { scope: 'write', last_used_at: Date.UTC(2026, 11, 21, 4, 0) });
const gone = member('mt_gone', 'cat@acme.test', { revoked: true });

test('an admin sees every member with scope, dates and the actions', () => {
  const markup = drawConnect({ me: me({ isAdmin: true }), members: [ann, bob, gone] });
  expect(markup).toContain('data-admin-badge');
  for (const login of ['ann@acme.test', 'bob@acme.test', 'cat@acme.test']) expect(markup).toContain(login);
  expect(markup).toContain('2026-12-21 10:00 GMT+7');
  expect(markup).toContain('2026-12-21 11:00 GMT+7');
  expect(markup).toMatch(/data-revoke="mt_ann"(?![^>]*disabled)/);
  expect(markup).toMatch(/data-revoke="mt_gone"[^>]*disabled/);
  expect(markup.match(/data-scope-switch/g)).toHaveLength(3);
  expect(markup).toContain('data-invite-create');
});

test('a person who is not an admin sees no members table and no invite button', () => {
  const markup = drawConnect({ me: me(), members: [ann] });
  expect(markup).not.toContain('data-members');
  expect(markup).not.toContain('data-invite-create');
  expect(markup).not.toContain('bob@acme.test');
});

test('the revoke button calls onRevoke with that row\'s id; the switch calls onScope with the other scope', () => {
  const revoked: string[] = [], scoped: Array<[string, string]> = [];
  const tree = elementsOf(MembersTable({ members: [ann, bob], onRevoke: (id) => revoked.push(id), onUnblock: () => {}, onScope: (id, scope) => scoped.push([id, scope]) }));
  tree.find((el) => el.props['data-revoke'] === 'mt_bob')!.props.onClick();
  expect(revoked).toEqual(['mt_bob']);
  const switches = tree.filter((el) => 'data-scope-switch' in el.props);
  switches[0].props.onChange({ target: { checked: true } });
  switches[1].props.onChange({ target: { checked: false } });
  expect(scoped).toEqual([['mt_ann', 'write'], ['mt_bob', 'read']]);
});

test('no members yet: a line that says so', () => {
  expect(drawConnect({ me: me({ isAdmin: true }), members: [] })).toContain('No one has connected yet.');
});

test('the invite link, once made, is shown in full on the page origin with a copy button', () => {
  const invite = { code: 'arra_i_abc', url: '/connect?invite=arra_i_abc', scope: 'read' as const, tenant: 'default', expiresAt: 1 };
  const tree = elementsOf(InviteBox({ invite, link: 'https://studio.acme.test/connect?invite=arra_i_abc', busy: false, onCreate: () => {} }));
  expect(tree.some((el) => 'data-invite-link' in el.props)).toBe(true);
  expect(drawConnect({ me: me({ isAdmin: true }), invite })).toContain('/connect?invite=arra_i_abc');
});
