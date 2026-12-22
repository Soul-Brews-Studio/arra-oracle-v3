// crossOriginRefusal is the browser half of Connect's check: Sec-Fetch-Site and Origin, and nothing about the body.
import { expect, test } from 'bun:test';
import { crossOriginRefusal } from '@/connect/cross-site.ts';

const req = (headers: Record<string, string>) => new Request('http://local/x', { method: 'POST', headers });

test('no browser headers and no content-type is fine', () => expect(crossOriginRefusal(req({}))).toBeNull());
test('same-origin and none are fine', () => {
  expect(crossOriginRefusal(req({ 'sec-fetch-site': 'same-origin' }))).toBeNull();
  expect(crossOriginRefusal(req({ 'sec-fetch-site': 'none' }))).toBeNull();
});
test('cross-site and same-site are refused', () => {
  expect(crossOriginRefusal(req({ 'sec-fetch-site': 'cross-site' }))).toContain('another site');
  expect(crossOriginRefusal(req({ 'sec-fetch-site': 'same-site' }))).toContain('another site');
});
test('an Origin that is not this host is refused; this host is fine; null is refused', () => {
  expect(crossOriginRefusal(req({ origin: 'https://evil.test', host: 'local' }))).toContain('another origin');
  expect(crossOriginRefusal(req({ origin: 'http://local', host: 'local' }))).toBeNull();
  expect(crossOriginRefusal(req({ origin: 'null', host: 'local' }))).toContain('another origin');
});
