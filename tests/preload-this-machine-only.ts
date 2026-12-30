/**
 * bunfig.toml preload: a test asks nobody but itself. A fetch to port 47778, where the owner's own server listens, a fetch to another
 * machine and a call of the `tailscale` program are refused, and the test file ends red even when the code under test swallows the refusal.
 * It sees Bun.spawn, Bun.spawnSync and fetch of the test process; not a child process, node:child_process or a raw socket.
 */
import { afterAll } from 'bun:test';
import { isLoopback } from '@/arra/net.ts';

/** Why this address is not a test's to ask, or null. tests/http/core.test.ts asks the live port when it is told to. */
export function notOurs(input: unknown): string | null {
  let url: URL;
  try { url = new URL(input instanceof Request ? input.url : String(input)); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  if (url.port === '47778' && process.env.ORACLE_LIVE_CONTRACT !== '1') return `fetch to the live port: ${url.host}`; // first, whatever the host
  const host = url.hostname.replace(/^\[|\]$/g, ''), here = (name: string) => name === 'localhost' || name.endsWith('.localhost') || isLoopback(name);
  const proxy = url.protocol === 'http:' ? process.env.HTTP_PROXY || process.env.http_proxy : ''; // a test's own proxy on this machine answers
  if (proxy && URL.canParse(proxy) && here(new URL(proxy).hostname)) return null;
  if (!here(host)) return `fetch to another machine: ${url.host}`;
  return null;
}
export const isTailscale = (command: unknown): boolean => /(^|\/)tailscale$/i.test(String((Array.isArray(command) ? command : (command as { cmd?: unknown[] })?.cmd)?.[0]));

export const refusals: string[] = [];
const refuse = (why: string): never => { refusals.push(why); throw new Error(`refused in a test: ${why} (tests/preload-this-machine-only.ts)`); };

const real = { fetch: globalThis.fetch, spawn: Bun.spawn, spawnSync: Bun.spawnSync } as Record<string, (...args: any[]) => any>;
globalThis.fetch = Object.assign(async (input: unknown, init?: unknown) => { const why = notOurs(input); return why ? refuse(why) : real.fetch!(input, init); }, globalThis.fetch) as typeof fetch;
for (const name of ['spawn', 'spawnSync'] as const) (Bun as any)[name] = (...args: unknown[]) => (isTailscale(args[0]) ? refuse('the tailscale program') : real[name]!(...args));

afterAll(() => { if (refusals.length) throw new Error(`this file asked outside itself: ${[...new Set(refusals)].join(', ')}`); });
