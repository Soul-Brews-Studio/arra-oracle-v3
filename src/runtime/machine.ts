import { machineName } from '@/content-types/node.ts';

/** Which machine answers: the short host name the indexer writes to `machine`, and its tailnet DNS name when known. */
export interface MachineInfo { name: string; tailnet: string | null }

/** Runs `<bin> status --json` and returns its stdout, or null when it did not succeed. Injected by tests. */
export type TailscaleRun = (bin: string) => Promise<string | null>;

// `tailscale` on the PATH, then the macOS app's own binary (the app does not put one on the PATH).
const BINARIES = ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'];
const PROBE_TIMEOUT_MS = 1500;
const DNS_NAME = /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/;
const HAS_IPV4 = /\b\d{1,3}(\.\d{1,3}){3}\b/;

let cached: string | null = null;

/** The tailnet name read at startup, never read again: null until the probe answers, and for good when it cannot. */
export const tailnetName = (): string | null => cached;

/** Self.DNSName of `tailscale status --json`, without its trailing dot. null for anything that is not a DNS name (an address never is one). */
export function parseTailnetName(stdout: string): string | null {
  let raw: unknown;
  try { raw = JSON.parse(stdout)?.Self?.DNSName; } catch { return null; }
  if (typeof raw !== 'string') return null;
  const name = raw.trim().replace(/\.$/, '').toLowerCase();
  return name.length <= 253 && DNS_NAME.test(name) && !HAS_IPV4.test(name) ? name : null;
}

async function runTailscale(bin: string): Promise<string | null> {
  const proc = Bun.spawn([bin, 'status', '--json'], { stdin: 'ignore', stdout: 'pipe', stderr: 'ignore', timeout: PROBE_TIMEOUT_MS, killSignal: 'SIGKILL' });
  const out = await new Response(proc.stdout).text();
  return (await proc.exited) === 0 ? out : null;
}

/** Asks tailscale for this machine's name; null when it is missing, logged out, slow or answers with something odd. Never throws. */
export async function readTailnetName(run: TailscaleRun = runTailscale): Promise<string | null> {
  for (const bin of BINARIES) {
    try {
      const out = await run(bin);
      const name = out === null ? null : parseTailnetName(out);
      if (name) return name;
    } catch { /* not installed or not runnable: try the next one */ }
  }
  return null;
}

/** Called once at server start: fills the cache in the background, so a health call never waits on or spawns anything. */
export function startTailnetProbe(run?: TailscaleRun): Promise<void> {
  return readTailnetName(run).then((name) => { cached = name; });
}

export const machineInfo = (): MachineInfo => ({ name: machineName(), tailnet: tailnetName() });
