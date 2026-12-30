import { afterEach, describe, expect, test } from 'bun:test';
import type { NavItem } from '../nav-types';

const canvas = { path: '/', label: 'Canvas', group: 'main', studio: 'canvas.buildwithoracle.com' } as unknown as NavItem;
const forum = { path: '/', label: 'Forum', group: 'main', studio: 'forum.buildwithoracle.com' } as unknown as NavItem;
const g = globalThis as { window?: unknown; localStorage?: unknown };
// host.ts reads localStorage at import time; bun has none outside a DOM.
g.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const at = (href: string) => {
  const u = new URL(href);
  g.window = { location: { hostname: u.hostname, port: u.port, origin: u.origin, protocol: u.protocol } };
};
afterEach(() => { delete g.window; });
// host.ts reads window.location at import time; load it with a real-looking window
// (another test file may leave a bare `window` stub on globalThis).
at('http://localhost:47944/');
const { externalHost, keepInApp, leavesSelfServedApp } = await import('../external');
delete g.window;

describe('nav items that leave the app', () => {
  test('served by an arra backend: Canvas stays in-app, Forum still opens its own site', () => {
    at('http://localhost:47944/hub');
    const [c, f] = keepInApp([canvas, forum]);
    expect(c.path).toBe('/canvas');
    expect(c.studio).toBeUndefined();
    expect(f.studio).toBe('forum.buildwithoracle.com');
  });
  test('on the public studio domain nothing is rewritten', () => {
    at('https://studio.buildwithoracle.com/');
    expect(keepInApp([canvas])[0]).toBe(canvas);
  });
  test('studio and vector pages are in this bundle; forum and schedule are not', () => {
    expect(leavesSelfServedApp({ studio: 'studio.buildwithoracle.com' })).toBe(false);
    expect(leavesSelfServedApp({ studio: 'vector.buildwithoracle.com' })).toBe(false);
    expect(leavesSelfServedApp({ studio: undefined })).toBe(false);
    expect(leavesSelfServedApp({ studio: 'forum.buildwithoracle.com' })).toBe(true);
    expect(leavesSelfServedApp({ studio: 'schedule.buildwithoracle.com' })).toBe(true);
  });
  test('the tooltip names the host it opens', () => {
    expect(externalHost('https://forum.buildwithoracle.com/?host=x')).toBe('forum.buildwithoracle.com');
  });
});
