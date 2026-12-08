/**
 * Plugin servers must not outlive the arra process that started them (#3155).
 *
 * A `server` plugin is a separate process. When arra exits through any path that skips its shutdown hook (SIGKILL, a crash, a test
 * runner that ends) nothing told the child to stop, and 307 `bun serve.ts` processes piled up with parent pid 1. SIGKILL cannot be
 * caught by the parent, so the child has to notice by itself: the loader runs every server command through a tiny guard process
 * that owns the real command and ends it when its own parent is gone. Existing plugins need no change.
 *
 *   arra --stdin pipe--> guard (bun -e ...) --own process group--> plugin command (bun serve.ts, just serve, ...)
 *
 * The guard ends the plugin (SIGTERM to its whole group, SIGKILL after two seconds) on: stdin EOF (the kernel closes arra's end of
 * the pipe when arra dies, however it dies), a parent pid that changed or no longer exists (polled, in case stdin was inherited by
 * something else), and SIGTERM/SIGINT/SIGHUP. It exits with the plugin's exit code when the plugin ends by itself.
 *
 * Plugins that spawn their own workers can read ARRA_PARENT_PID (the arra pid) and do the same.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { UnifiedPluginServer } from './unified-server.ts';

const OFF = new Set(['0', 'off', 'false', 'no', 'none']);

/** ARRA_PLUGIN_SERVERS=off: this process starts no plugin servers, at boot or on a first request. Unset means on. */
export function pluginServersEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.ARRA_PLUGIN_SERVERS?.trim().toLowerCase();
  return !(value && OFF.has(value));
}

/** ARRA_PLUGIN_GUARD=off runs the command unwrapped (debugging only; a SIGKILLed arra then leaves the child behind). */
function guardEnabled(): boolean {
  const value = process.env.ARRA_PLUGIN_GUARD?.trim().toLowerCase();
  return process.platform !== 'win32' && !(value && OFF.has(value));
}

export const GUARD_MARKER = 'arra-plugin-guard';

const GUARD_SOURCE = `
const spec = JSON.parse(process.env.ARRA_PLUGIN_GUARD_CMD || '[]');
delete process.env.ARRA_PLUGIN_GUARD_CMD;
const parent = Number(process.env.ARRA_PARENT_PID);
let child;
let stopping = false;
const signalGroup = (sig) => { try { process.kill(-child.pid, sig); } catch { try { child.kill(sig); } catch {} } };
const stop = () => {
  if (stopping || !child) return;
  stopping = true;
  signalGroup('SIGTERM');
  setTimeout(() => { signalGroup('SIGKILL'); process.exit(143); }, 2000);
};
try {
  child = Bun.spawn(spec, { cwd: process.cwd(), env: process.env, stdin: 'ignore', stdout: 'inherit', stderr: 'inherit', detached: true });
} catch (error) {
  console.error('${GUARD_MARKER}: cannot start ' + spec.join(' ') + ': ' + (error && error.message || error));
  process.exit(127);
}
child.exited.then((code) => { signalGroup('SIGTERM'); process.exit(code ?? 1); });
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, stop);
process.stdin.resume();
process.stdin.on('end', stop);
process.stdin.on('close', stop);
if (parent > 0) setInterval(() => {
  let alive = process.ppid === parent;
  if (alive) { try { process.kill(parent, 0); } catch { alive = false; } }
  if (!alive) stop();
}, 1000);
`;

/** What Bun.spawn runs for a plugin server: the guard around the manifest's command, or the command itself when the guard is off. */
export function serverCommand(server: UnifiedPluginServer): { cmd: string[]; env: Record<string, string>; guarded: boolean } {
  const plain = [server.command, ...(server.args ?? [])];
  if (!guardEnabled()) return { cmd: plain, env: {}, guarded: false };
  // Bun.spawn throws for a command that does not exist, which the loader reports as a 500. Behind the guard the failure would only
  // show as exit code 127, so keep the old answer: look the command up here, before wrapping.
  const found = server.command.includes('/') ? existsSync(resolve(server.dir, server.command)) : Bun.which(server.command, { PATH: server.env?.PATH ?? process.env.PATH ?? '', cwd: server.dir }) !== null;
  if (!found) throw new Error(`plugin server command not found: ${server.command}`);
  return {
    cmd: [process.execPath, '-e', GUARD_SOURCE, GUARD_MARKER],
    env: { ARRA_PLUGIN_GUARD_CMD: JSON.stringify(plain) },
    guarded: true,
  };
}
