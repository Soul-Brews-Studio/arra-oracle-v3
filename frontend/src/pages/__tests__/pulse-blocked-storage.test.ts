/** A browser that blocks its storage: reading `window.localStorage` itself throws. Studio's pages still load. */
import { expect, test } from 'bun:test';

const blocked = () => { throw new DOMException('blocked', 'SecurityError'); };
const page = { location: new URL('http://localhost:47778/pulse'), addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true, history: { state: null, replaceState: () => {} }, fetch: async () => new Response('{}') };
Object.defineProperty(page, 'localStorage', { get: blocked });
Object.defineProperty(globalThis, 'localStorage', { get: blocked, configurable: true });
Object.assign(globalThis, { window: page, document: { documentElement: { dataset: {} }, querySelector: () => null, addEventListener: () => {} } });

test('Pulse, the header and the whole of shared-ui load, and the values are off', async () => {
  expect(() => localStorage).toThrow('blocked');
  const shared = await import('@ui-oracle/shared-ui');
  expect(typeof (await import('../Pulse')).Pulse).toBe('function');
  expect(typeof (await import('../../components/Header')).StudioExtras).toBe('function');
  expect([shared.getTenantToken(), shared.getTenant(), shared.getSpace(), shared.isDefault]).toEqual(['', '', 'all', true]);
  shared.setTenantToken('x');
  expect(shared.getTenantToken()).toBe('');
});
