// /connect?invite=<code> carries the invite; the link an admin hands on is the page's origin + that path.
import { expect, test } from 'bun:test';
import { inviteFromSearch, inviteLink } from '../connect-model';

test('the invite code is read from the query, and is empty when there is none', () => {
  expect(inviteFromSearch('?invite=arra_i_abc')).toBe('arra_i_abc');
  expect(inviteFromSearch('?x=1&invite=%20arra_i_abc%20')).toBe('arra_i_abc');
  expect(inviteFromSearch('')).toBe('');
  expect(inviteFromSearch('?other=1')).toBe('');
});

test('an invite link is the origin plus the server\'s relative url', () => {
  expect(inviteLink('/connect?invite=arra_i_abc', 'https://studio.acme.test')).toBe('https://studio.acme.test/connect?invite=arra_i_abc');
});
