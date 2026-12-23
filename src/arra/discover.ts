/**
 * `arra discover` — which machines on the tailnet run an arra hub.
 *
 * Reads the peer list from `tailscale status --json` (online peers + this machine), then asks
 * each one GET /api/v1/federation/hub on the arra port, in parallel, 1.5 s each. Only answers
 * that name a hub are listed. `hosts` (comma list) skips tailscale and probes exactly those: host
 * names or IP addresses, each with a port of its own or not. A redirect is not followed.
 */
import { isIP } from 'node:net';

const PROBE_MS = 1500;

interface TsPeer { HostName?: string; DNSName?: string; TailscaleIPs?: string[]; Online?: boolean }

/** Who is asked, and how: given from outside, so that a test names its own. */
export interface TailnetNetwork { hosts(): string[]; ask(url: string): Promise<Response> }
const TAILNET: TailnetNetwork = { hosts: tailnetHosts, ask: (url) => fetch(url, { signal: AbortSignal.timeout(PROBE_MS), redirect: 'manual' }) };
/** Under test, a server a test started included: no machine is listed and none is asked, also not one that `hosts` names. */
const NOBODY: TailnetNetwork = { hosts: () => [], ask: async () => new Response(null, { status: 503 }) };
const network = (): TailnetNetwork => (process.env.NODE_ENV === 'test' ? NOBODY : TAILNET);

export function tailnetHosts(): string[] {
  const proc = Bun.spawnSync(['tailscale', 'status', '--json'], { stdout: 'pipe', stderr: 'pipe', timeout: 5000 });
  if (proc.exitCode !== 0) return [];
  try {
    const status = JSON.parse(proc.stdout.toString()) as { Self?: TsPeer; Peer?: Record<string, TsPeer> };
    const peers = [status.Self, ...Object.values(status.Peer ?? {}).filter((p) => p.Online)].filter(Boolean) as TsPeer[];
    return [...new Set(peers.map((p) => p.DNSName?.replace(/\.$/, '') || p.TailscaleIPs?.[0] || '').filter(Boolean))];
  } catch {
    return [];
  }
}

const isPort = (port: unknown): port is number => Number.isInteger(port) && (port as number) >= 1 && (port as number) <= 65535;
const LABEL = /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$/i;
/** A name that ends in a number is read as an IPv4 address by every URL parser (127.1, 0x7f000001), so it must be a whole one. */
const isHostName = (name: string): boolean => {
  const labels = name.replace(/\.$/, '').split('.');
  return /^(\d+|0x[0-9a-f]*)$/i.test(labels.at(-1)!) ? isIP(name) === 4 : name.length <= 253 && labels.every((label) => LABEL.test(label));
};
const isIPv6 = (text: string): boolean => isIP(text) === 6 && !text.includes('%');

/** What the caller named, as `host:port` of an address. Anything else than a name or an IP with a port or without is refused: it would choose the path too. */
function hostAndPort(given: unknown, port: number): string {
  const text = typeof given === 'string' ? given : '';
  if (isIPv6(text)) return `[${text}]:${port}`;
  const [, host = '', inBrackets, own] = /^(\[([^\]]*)\]|[^:[\]]*)(?::(\d{1,5}))?$/.exec(text) ?? [];
  if ((inBrackets === undefined ? isHostName(host) : isIPv6(inBrackets)) && (own === undefined || isPort(Number(own)))) return `${host}:${own ?? port}`;
  throw new Error(`hosts: ${JSON.stringify(given)?.slice(0, 80)} is not a host name or an IP address, with a port (1 to 65535) or without`);
}
/** `hosts` as it came, a comma list or a list, or null when none is given. All of it is judged before one machine is asked. */
function namedHosts(hosts: unknown, port: number): string[] | null {
  if (hosts === undefined || hosts === null) return null;
  const list: unknown[] = typeof hosts === 'string' ? hosts.split(',') : Array.isArray(hosts) ? hosts : [hosts];
  return list.map((host) => (typeof host === 'string' ? host.trim() : host)).filter((host) => host !== '').map((host) => hostAndPort(host, port));
}

/** `address`: host and port. */
export async function probeHub(address: string, { ask }: Pick<TailnetNetwork, 'ask'> = network()) {
  const url = `http://${address}`;
  try {
    const res = await ask(`${url}/api/v1/federation/hub`);
    if (!res.ok) return null;
    const body = await res.json() as { hub?: string; nodes?: number; sha?: string | null };
    return body.hub ? { hub: body.hub, url, nodes: body.nodes ?? 0, sha: body.sha ?? null } : null;
  } catch {
    return null;
  }
}

export async function discoverHubs(opts: { port?: number; hosts?: string | string[] } = {}, net: TailnetNetwork = network()) {
  if (opts.port !== undefined && !isPort(opts.port)) throw new Error('port: a whole number from 1 to 65535');
  const port = opts.port ?? Number(process.env.ORACLE_PORT || 47778);
  const hosts = namedHosts(opts.hosts, port) ?? net.hosts().map((host) => `${host}:${port}`);
  const found = (await Promise.all(hosts.map((host) => probeHub(host, net)))).filter((x): x is NonNullable<typeof x> => !!x);
  return { port, probed: hosts.length, hubs: found };
}
