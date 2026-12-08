/**
 * Startup sweep for plugin servers a previous arra left behind (#3155). It REPORTS and never kills: whether a stray `bun serve.ts`
 * is garbage or somebody's running service is the owner's call, and a wrong guess here would take a live service down.
 *
 * A leftover is a process whose parent is pid 1 (its arra is gone), whose command line is a plugin's server command (or the guard
 * around it, server-guard.ts) and whose working directory is that plugin's folder. The cwd is what separates it from an unrelated
 * `bun serve.ts` somewhere else.
 */
import { realpathSync } from 'node:fs';
import { basename } from 'node:path';
import { GUARD_MARKER, pluginServersEnabled } from './server-guard.ts';
import type { UnifiedPluginServer } from './unified-server.ts';

export interface LeftoverServer {
  plugin: string;
  pid: number;
  dir: string;
}

interface Row { pid: number; command: string }
type Run = (cmd: string[]) => string;

const run: Run = (cmd) => {
  const out = Bun.spawnSync(cmd, { stdout: 'pipe', stderr: 'ignore', timeout: 3000 });
  return out.exitCode === 0 || out.stdout.length ? out.stdout.toString() : '';
};

const real = (path: string) => { try { return realpathSync(path); } catch { return path; } }; // lsof shows /private/var where the manifest says /var

/** `ps` shows the resolved executable (`/Users/x/.bun/bin/bun serve.ts`), the manifest the bare name (`bun serve.ts`): compare the basename. */
function sameCommand(commandLine: string, wanted: string): boolean {
  const [exe = '', ...args] = commandLine.split(' ');
  const [wantedExe = '', ...wantedArgs] = wanted.split(' ');
  return basename(exe) === basename(wantedExe) && args.join(' ') === wantedArgs.join(' ');
}

function orphanRows(ps: string): Row[] {
  const rows: Row[] = [];
  for (const line of ps.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (m && m[2] === '1') rows.push({ pid: Number(m[1]), command: m[3]!.trim() });
  }
  return rows;
}

/** `lsof -Fpn` prints `p<pid>` then `n<path>` per process. */
function cwdByPid(lsof: string): Map<number, string> {
  const map = new Map<number, string>();
  let pid = 0;
  for (const line of lsof.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (line.startsWith('n') && pid) map.set(pid, line.slice(1));
  }
  return map;
}

export function findLeftoverPluginServers(servers: UnifiedPluginServer[], exec: Run = run): LeftoverServer[] {
  if (!servers.length || process.platform === 'win32') return [];
  const commands = new Map(servers.map((s) => [[s.command, ...(s.args ?? [])].join(' '), s]));
  const candidates = orphanRows(exec(['ps', '-axo', 'pid=,ppid=,command=']))
    .filter((row) => row.command.includes(GUARD_MARKER) || [...commands.keys()].some((c) => sameCommand(row.command, c)));
  if (!candidates.length) return [];
  const cwds = cwdByPid(exec(['lsof', '-a', '-d', 'cwd', '-Fpn', '-p', candidates.map((c) => c.pid).join(',')]));
  const byDir = new Map(servers.map((s) => [real(s.dir), s]));
  const found: LeftoverServer[] = [];
  for (const row of candidates) {
    const dir = cwds.get(row.pid);
    const owner = dir ? byDir.get(real(dir)) : undefined;
    if (owner && dir) found.push({ plugin: owner.plugin, pid: row.pid, dir });
  }
  return found;
}

/** Warn once per plugin with the pids; never signals anything. */
export function sweepLeftoverPluginServers(servers: UnifiedPluginServer[], warn: (message: string) => void = console.warn, exec?: Run): LeftoverServer[] {
  if (!pluginServersEnabled()) return []; // this process starts no servers, so there is nothing to compare against
  let found: LeftoverServer[] = [];
  try { found = findLeftoverPluginServers(servers, exec); } catch { return []; } // a sweep must never stop the server from starting
  const byPlugin = new Map<string, LeftoverServer[]>();
  for (const item of found) byPlugin.set(item.plugin, [...(byPlugin.get(item.plugin) ?? []), item]);
  for (const [plugin, items] of byPlugin) {
    const pids = items.map((i) => i.pid);
    const shown = pids.slice(0, 10).join(' ') + (pids.length > 10 ? ` and ${pids.length - 10} more` : '');
    warn(`[unified-plugin] ${items.length} leftover server process(es) of ${plugin} from a previous run (parent pid 1, cwd ${items[0]!.dir}): ${shown}. Not stopped; end them yourself (kill <pid>) if they are not wanted.`);
  }
  return found;
}
