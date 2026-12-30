// Admin: a blocked person shows a Blocked badge on each row, and one Unblock button (on their newest row) that calls onUnblock with its id.
import { expect, mock, test } from 'bun:test';
import * as real from '@ui-oracle/shared-ui';
import { drawConnect, elementsOf, me, member } from './kit';

mock.module('@ui-oracle/shared-ui', () => ({ ...real, useT: () => real.t }));
const { MembersTable } = await import('../MembersTable');

const annNew = member('mt_ann2', 'ann@acme.test', { revoked: true, blocked: true });
const annOld = member('mt_ann1', 'ann@acme.test', { revoked: true, blocked: true });
const bob = member('mt_bob', 'bob@acme.test', { blocked: false });

test('the page marks Ann blocked and offers Unblock once; Bob has neither', () => {
  const markup = drawConnect({ me: me({ isAdmin: true }), members: [annNew, annOld, bob] });
  expect(markup).toContain('data-blocked="mt_ann2"');
  expect(markup).toContain('data-blocked="mt_ann1"');
  expect(markup).not.toContain('data-blocked="mt_bob"');
  expect(markup.match(/data-unblock=/g)).toHaveLength(1);
  expect(markup).toContain('data-unblock="mt_ann2"');
  expect(markup).toContain('>Unblock<');
  expect(markup).toContain('data-revoke-blocks-hint');
});

test('Unblock calls onUnblock with the row id', () => {
  const unblocked: string[] = [];
  const tree = elementsOf(MembersTable({ members: [annNew, annOld, bob], onRevoke: () => {}, onUnblock: (id) => unblocked.push(id), onScope: () => {} }));
  tree.find((el) => el.props['data-unblock'] === 'mt_ann2')!.props.onClick();
  expect(unblocked).toEqual(['mt_ann2']);
});
