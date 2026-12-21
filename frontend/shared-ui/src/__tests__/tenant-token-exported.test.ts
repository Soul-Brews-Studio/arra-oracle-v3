// #3328: Studio (and a plugin page) sets the tenant token through the package, not by reaching into space.ts.
import '../components/AppSidebar/__tests__/env';
import { expect, test } from 'bun:test';
import { getTenantToken, setTenantToken } from '@ui-oracle/shared-ui';

test('getTenantToken and setTenantToken are exported from @ui-oracle/shared-ui', () => {
  expect(typeof setTenantToken).toBe('function');
  expect(typeof getTenantToken).toBe('function');
});
