/**
 * A plugin that serves a private space and calls this server back over HTTP (oracle-dig stores a trace that way) sends a
 * request of its own: without X-Oracle-Tenant it is the default space's, and the caller's words are stored there for all to
 * read. So inside such a call a request to this server names that space or fails; it is never sent. The host calls
 * (ctx.host.*) need no header: they run in the caller's space. A process the plugin starts is out of reach of this.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { lookup } from 'node:dns/promises';
import os from 'node:os';
import { isLoopbackBase } from '../arra/loopback-base.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { TENANT_HEADER, activeTenantId } from '../middleware/tenant.ts';

type Env = Record<string, string | undefined>;
const serving = new AsyncLocalStorage<{ plugin: string; space: string }>();
const guarded = new WeakSet<object>();
/** More names a call to this machine's own port may have: with a final dot, any address, IPv4 written as IPv6. */
const THIS_MACHINE = /^(?:(?:.+\.)?localhost\.?|0\.0\.0\.0|\[::\]|\[::ffff:(?:7f[0-9a-f]{2}:[0-9a-f]{1,4}|0:0)\])$/i;

/** The addresses this machine has now: its LAN, its tailnet, whatever it is called there. */
const ownAddresses = () => new Set(Object.values(os.networkInterfaces()).flatMap((list) => (list ?? []).map(({ address }) => address.replace(/%.*$/, '').toLowerCase())));
const bareHost = (url: URL) => url.hostname.toLowerCase().replace(/^\[|\]$|\.$/g, '');

function onThisMachine(url: URL): boolean {
  if (isLoopbackBase(url.origin) || THIS_MACHINE.test(url.hostname)) return true;
  const host = bareHost(url), name = os.hostname().toLowerCase();
  return ownAddresses().has(host) || host === name || host.split('.')[0] === name.split('.')[0];
}

/** Any other name for this machine (a tailnet name, an entry in a hosts file): the resolver knows what it stands for. */
async function resolvesHere(url: URL): Promise<boolean> {
  try { const own = ownAddresses(); return (await lookup(bareHost(url), { all: true })).some(({ address }) => own.has(address.toLowerCase()) || /^(127\.|::1$)/.test(address)); } catch { return false; }
}

/** The server's own port, or the standard one of a proxy in front of it (`tailscale serve`) when the path is this server's. */
function ownDoor(url: URL, env: Env): boolean {
  const ports = [env.ORACLE_PORT, env.PORT, '47778'].map((port) => port?.trim()).filter(Boolean);
  return ports.includes(url.port) || (url.port === '' && /^\/(api|mcp)(\/|$)/.test(url.pathname));
}

/** True for a URL of this server: a configured base address of it, or its port on this machine. */
export function isOwnServer(url: URL, env: Env = process.env): boolean {
  for (const base of [env.ORACLE_HTTP_URL, env.ORACLE_API, env.NEO_ARRA_API]) {
    try { if (base?.trim() && new URL(base.trim()).origin === url.origin) return true; } catch { /* not a URL */ }
  }
  return ownDoor(url, env) && onThisMachine(url);
}

function guardFetch(): void {
  const real = globalThis.fetch;
  if (guarded.has(real)) return;
  const own = Object.assign(async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const call = serving.getStore();
    if (call) {
      const request = input instanceof Request ? input : null;
      const url = new URL(request?.url ?? String(input));
      const named = (init?.headers ? new Headers(init.headers as Record<string, string>) : request?.headers)?.get(TENANT_HEADER)?.trim();
      if ((!named || canonicalSpaceId(named) !== call.space) && (isOwnServer(url) || (ownDoor(url, process.env) && await resolvesHere(url)))) {
        throw new Error(`Plugin "${call.plugin}" called this server without naming the space it serves: refused, so nothing of a private space is stored or read elsewhere. Send ${TENANT_HEADER}, or use ctx.host.`);
      }
    }
    return real(input, init);
  }, real) as typeof fetch;
  guarded.add(own);
  globalThis.fetch = own;
}

/** Run a plugin's handler; in a private space, with its calls back to this server held to that space. */
export function servingOwnSpace<T>(plugin: string, run: () => T): T {
  const space = activeTenantId();
  if (!isPrivateSpace(space)) return run();
  guardFetch();
  return serving.run({ plugin, space: canonicalSpaceId(space) }, run);
}

// Before any plugin is loaded: one that keeps `fetch` in a constant of its own keeps the guarded one.
if (privateSpaces().size > 0) guardFetch();
