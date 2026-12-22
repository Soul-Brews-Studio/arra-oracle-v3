// The list of origins that may send credentials and read answers is exact: no wildcard, no suffix rule (#3388).
import { afterEach, expect, test } from 'bun:test';
import { allowedCorsOrigin, parseCorsOrigins } from '@/middleware/cors.ts';

const saved = process.env.ARRA_CORS_ORIGINS;
afterEach(() => { if (saved === undefined) delete process.env.ARRA_CORS_ORIGINS; else process.env.ARRA_CORS_ORIGINS = saved; });

test('the named default origins are allowed', () => {
  delete process.env.ARRA_CORS_ORIGINS;
  for (const origin of ['https://studio.buildwithoracle.com', 'https://feed.buildwithoracle.com', 'http://localhost:3000', 'http://127.0.0.1:3000']) {
    expect(allowedCorsOrigin(origin, parseCorsOrigins())).toBe(origin);
  }
});

test.each(['https://anything.buildwithoracle.com', 'https://a.b.buildwithoracle.com', 'https://buildwithoracle.com',
  'https://studio.buildwithoracle.com.evil.example', 'http://studio.buildwithoracle.com', 'http://localhost:9999', 'null'])(
  '%s is not on the list, so it is not allowed', (origin) => {
    delete process.env.ARRA_CORS_ORIGINS;
    expect(allowedCorsOrigin(origin, parseCorsOrigins())).toBeNull();
  });

test('ARRA_CORS_ORIGINS replaces the defaults, and is exact too', () => {
  process.env.ARRA_CORS_ORIGINS = 'https://studio.example.test, http://localhost:5173';
  const policy = parseCorsOrigins();
  expect(allowedCorsOrigin('https://studio.example.test', policy)).toBe('https://studio.example.test');
  expect(allowedCorsOrigin('http://localhost:5173', policy)).toBe('http://localhost:5173');
  expect(allowedCorsOrigin('https://studio.buildwithoracle.com', policy)).toBeNull();
  expect(allowedCorsOrigin('https://x.studio.example.test', policy)).toBeNull();
});
