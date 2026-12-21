// #3328: Save writes the token where shared-ui reads it (localStorage 'arra-tenant-token'); Clear, shown only when a
// token is set, removes it.
import { expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { TenantTokenCard, clearTenantToken, saveTenantToken } from '../TenantTokenCard';

test('no token: no Clear button; save stores the trimmed token, then Clear shows; clear removes it', () => {
  localStorage.removeItem('arra-tenant-token');
  const none = draw(<TenantTokenCard />);
  expect(none).not.toContain('>Clear<');
  expect(none).toContain('data-tenant-token="none"');
  expect(saveTenantToken('   ')).toBe(false);
  expect(localStorage.getItem('arra-tenant-token')).toBeNull();
  expect(saveTenantToken('  tok-1  ')).toBe(true);
  expect(localStorage.getItem('arra-tenant-token')).toBe('tok-1');
  expect(draw(<TenantTokenCard />)).toContain('>Clear<');
  clearTenantToken();
  expect(localStorage.getItem('arra-tenant-token')).toBeNull();
});
