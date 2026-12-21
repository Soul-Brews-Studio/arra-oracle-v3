// #3328: the Settings card for the tenant token says a token is set, and never shows it: a password field, never filled in.
import { expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { TenantTokenCard } from '../TenantTokenCard';

test('a saved token: status "set", a password field, the token nowhere in the page', () => {
  localStorage.setItem('arra-tenant-token', 's3cret');
  const html = draw(<TenantTokenCard />);
  expect(html).toContain('type="password"');
  expect(html).not.toContain('s3cret');
  expect(html).toContain('data-tenant-token="set"');
  expect(html).toContain('A token is set in this browser.');
  localStorage.removeItem('arra-tenant-token');
});
