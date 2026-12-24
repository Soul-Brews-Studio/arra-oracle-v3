/**
 * Which machine the Studio is connected to (Nat 2026-12-21: show the machine name, not only localhost).
 * GET /api/health carries `machine: { name, tailnet }`: the short host name and the tailnet DNS name (null when the
 * server has none). An older server sends no block, and everything here answers null so the chip keeps its old text.
 */
import { useEffect, useState } from 'react';
import { apiUrl } from './host';

export interface Machine { name: string; tailnet: string | null }

// A tailnet name is a DNS name. It forms a URL here, so a value that is not one (an address included) is dropped.
const DNS_NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const IPV4 = /\b\d{1,3}(\.\d{1,3}){3}\b/;

/** The `machine` block of a health answer, or null when it is absent or not usable. */
export function parseMachine(health: unknown): Machine | null {
  const block = (health as { machine?: { name?: unknown; tailnet?: unknown } } | null)?.machine;
  if (!block || typeof block.name !== 'string' || !block.name.trim()) return null;
  const tailnet = typeof block.tailnet === 'string' ? block.tailnet.trim().replace(/\.$/, '').toLowerCase() : '';
  return { name: block.name.trim(), tailnet: DNS_NAME.test(tailnet) && !IPV4.test(tailnet) ? tailnet : null };
}

/** The port of a host as the Studio stores it (`localhost:47790`, `http://m5:47778/`), or null. */
export const portOf = (host: string): string | null => /:(\d+)\/*$/.exec(host.replace(/^https?:\/\//, ''))?.[1] ?? null;

/** https://<tailnet>:<port> of the connected server, or null while its tailnet name is unknown. */
export function tailnetUrl(machine: Machine | null, host: string): string | null {
  if (!machine?.tailnet) return null;
  const port = portOf(host);
  return `https://${machine.tailnet}${port ? `:${port}` : ''}`;
}

/** The page was opened on this very machine by its loopback name: the only place "open by name" is offered. */
export const isLoopbackPage = (hostname: string): boolean => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname.toLowerCase());

/** The "open by name" address: only on a loopback page, only with a known tailnet name. */
export const openByNameUrl = (machine: Machine | null, host: string, pageHostname: string): string | null =>
  isLoopbackPage(pageHostname) ? tailnetUrl(machine, host) : null;

let pending: Promise<Machine | null> | null = null;

/** One health read per page load, shared by every chip; a failed read is forgotten so the next mount asks again. */
function readMachine(): Promise<Machine | null> {
  pending ??= fetch(apiUrl('/api/health'))
    .then((res) => (res.ok ? res.json() : null))
    .then((body) => { const machine = parseMachine(body); if (!machine) pending = null; return machine; })
    .catch(() => { pending = null; return null; });
  return pending;
}

/** The connected server's machine, null until it answers and for a server that does not say. */
export function useMachine(): Machine | null {
  const [machine, setMachine] = useState<Machine | null>(null);
  useEffect(() => {
    let live = true;
    void readMachine().then((m) => { if (live) setMachine(m); });
    return () => { live = false; };
  }, []);
  return machine;
}
