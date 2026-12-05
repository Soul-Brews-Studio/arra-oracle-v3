// ORACLE_DISABLE_MIDDLEWARE turns optional middleware off by name; the ones that keep tenants apart, check keys,
// cap bodies or format errors are refused; startup and /api/health say which are off and which could be.
import { afterEach, expect, test } from 'bun:test';
import { middlewareSwitches, mw, fetchLayer, logMiddlewareSwitches } from '../../src/middleware/switches.ts';

const saved = process.env.ORACLE_DISABLE_MIDDLEWARE;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_DISABLE_MIDDLEWARE; else process.env.ORACLE_DISABLE_MIDDLEWARE = saved; });

test('optional ones switch off; required ones are refused with the reason; unknown names are reported', () => {
  const s = middlewareSwitches({ ORACLE_DISABLE_MIDDLEWARE: 'compress, etag,api-key-auth,tenant,nope' });
  expect(s.off).toEqual(['compress', 'etag']);
  expect(s.refused.map((r) => r.name)).toEqual(['api-key-auth', 'tenant']);
  expect(s.unknown).toEqual(['nope']);
  expect(s.on).toContain('api-key-auth');
  expect(s.canDisable.map((m) => m.name)).not.toContain('body-limit');
});

test('a switched-off plugin and fetch layer are replaced by no-ops', () => {
  process.env.ORACLE_DISABLE_MIDDLEWARE = 'compress,dedup';
  let made = 0;
  mw('compress', () => { made++; return {}; });
  mw('etag', () => { made++; return {}; });
  expect(made).toBe(1);
  const inner = (r: Request) => new Response('x');
  expect(fetchLayer('dedup', (f: typeof inner) => () => new Response('wrapped'))(inner)).toBe(inner);
});

test('startup says what is off, and what was refused', () => {
  const lines: string[] = [];
  logMiddlewareSwitches((l) => lines.push(l), { ORACLE_DISABLE_MIDDLEWARE: 'etag,error' });
  expect(lines[0]).toContain('OFF: etag');
  expect(lines[1]).toContain('refused to switch off error');
  const none: string[] = [];
  logMiddlewareSwitches((l) => none.push(l), {});
  expect(none[0]).toContain('can switch off: timeout, dedup');
});
