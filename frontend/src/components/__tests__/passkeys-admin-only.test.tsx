/** #3388: removing a passkey is admin only. Adding one stays open with a setup code (the server takes a live code from anyone). */
import { expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { PasskeysCard } from '../PasskeysCard';

test('a non-admin sees the card and the admin note', () => {
  const markup = draw(<PasskeysCard admin={false} />);
  expect(markup).toContain('Passkeys');
  expect(markup).toContain('data-admin-only');
});

test('an admin sees no admin note', () => {
  expect(draw(<PasskeysCard admin />)).not.toContain('data-admin-only');
});
