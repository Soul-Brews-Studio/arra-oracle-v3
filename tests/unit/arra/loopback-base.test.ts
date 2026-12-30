import { expect, test } from 'bun:test';
import { isLoopbackBase } from '@/arra/loopback-base.ts';

test('loopback literals', () => {
  for (const u of ['http://127.0.0.1:47778', 'http://127.1.2.3', 'http://localhost:1', 'http://LOCALHOST', 'http://[::1]:47778', 'https://127.0.0.1']) expect(isLoopbackBase(u)).toBe(true);
});
test('everything else, including look-alikes and junk', () => {
  for (const u of ['http://evil.localhost:1', 'http://localhost.evil.com', 'http://127.0.0.1.evil.com', 'http://10.0.0.1', 'http://100.64.0.9', 'http://0.0.0.0', 'https://m5.ts.net', 'nonsense', '', null, undefined]) expect(isLoopbackBase(u as string)).toBe(false);
});
