// #3328: Save writes the token where shared-ui reads it (server-keys.ts); Clear, shown only when a
// token is set, removes it.
import { expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { TenantTokenCard, clearTenantToken, saveTenantToken } from '../TenantTokenCard';

const KEY = 'arra-tenant-token@http://localhost:47778'; // the server it belongs to is in the name

test('no token: no Clear button; save stores the trimmed token, then Clear shows; clear removes it', () => {
  localStorage.removeItem(KEY);
  const none = draw(<TenantTokenCard />);
  expect(none).not.toContain('>Clear<');
  expect(none).toContain('data-tenant-token="none"');
  expect(saveTenantToken('   ')).toBe(false);
  expect(localStorage.getItem(KEY)).toBeNull();
  expect(saveTenantToken('  tok-1  ')).toBe(true);
  expect(localStorage.getItem(KEY)).toBe('tok-1');
  expect(draw(<TenantTokenCard />)).toContain('>Clear<');
  void clearTenantToken();
  expect(localStorage.getItem(KEY)).toBeNull();
});
