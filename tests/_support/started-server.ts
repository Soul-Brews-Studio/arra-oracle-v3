/**
 * A real server process for one test, on a port the OS picks.
 *
 * The child listens on port 0 and prints the port it got; nothing here guesses one. A random or fixed port is sooner or later
 * held by something else: 49152-65535 is where macOS puts every outgoing connection, and 13 of 49100-49599 were busy on the
 * Mac where two tests timed out on 2026-12-22. tests/build/no-picked-ports.test.ts keeps such ports out.
 *
 * A server that does not start is reported with what it wrote (#2918): output that nothing read once let a flake (#2905)
 * survive three CI cycles and two wrong diagnoses.
 */
import { join } from 'node:path';

export const REPO_ROOT = join(import.meta.dir, '..', '..');
/** The line each entry point prints after it listens: src/server.ts, bin/arra.ts, `arra serve foreground`. */
const LISTENS = /(?:HTTP Server listening on|HTTP server →|running in foreground on) http:\/\/localhost:([1-9]\d*)/;
const LAST_OUTPUT = 4000;

export interface StartServerOptions {
  /** Default: `bun src/server.ts`. */
  cmd?: string[];
  cwd?: string;
  /** On top of process.env without its ORACLE_DB_PATH, and ORACLE_PORT=0. */
  env: Record<string, string | undefined>;
  timeoutMs?: number;
}

export interface StartedServer {
  port: number;
  baseUrl: string;
  proc: Bun.Subprocess;
  /** Everything it wrote so far, stdout and stderr. */
  output(): string;
  /** Stops it and waits until it is gone. Safe to call twice. */
  stop(): Promise<void>;
}

/** Starts the server and waits until it said its port and answers /api/health. Throws with its last output when it does not. */
export async function startServer({ cmd = ['bun', 'src/server.ts'], cwd = REPO_ROOT, env, timeoutMs = 15_000 }: StartServerOptions): Promise<StartedServer> {
  // A database path of the shell never reaches the child: the test names one, or its data dir decides.
  const proc = Bun.spawn(cmd, { cwd, env: { ...process.env, ORACLE_PORT: '0', ORACLE_DB_PATH: undefined, ...env }, stdout: 'pipe', stderr: 'pipe' });
  let text = '';
  const collect = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    for await (const chunk of stream) text += decoder.decode(chunk, { stream: true });
  };
  const written = Promise.allSettled([collect(proc.stdout), collect(proc.stderr)]);
  const stop = async () => { proc.kill(); await proc.exited; };

  const deadline = Date.now() + timeoutMs;
  let missing = 'it never said which port it listens on';
  while (proc.exitCode === null && proc.signalCode === null && Date.now() < deadline) {
    const port = Number(LISTENS.exec(text)?.[1] ?? 0);
    if (port) {
      const baseUrl = `http://127.0.0.1:${port}`;
      missing = `${baseUrl}/api/health did not answer ok`;
      const ok = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(2000) }).then((res) => res.ok, () => false);
      if (ok) return { port, baseUrl, proc, output: () => text, stop };
    }
    await Bun.sleep(50);
  }

  const ended = proc.exitCode !== null || proc.signalCode !== null;
  await stop();
  if (ended) await Promise.race([written, Bun.sleep(1000)]); // its last words can come after the exit
  const why = ended ? `it exited with code ${proc.exitCode} signal ${proc.signalCode}` : `not ready after ${timeoutMs} ms: ${missing}`;
  throw new Error(`server did not start (${cmd.join(' ')}): ${why}\n--- its last output ---\n${text.slice(-LAST_OUTPUT) || '(none)'}`);
}

/** A port on which nothing listens, for a test that expects no answer there. Never for a server: that one takes port 0. */
export async function closedPort(): Promise<number> {
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
  const { port } = server;
  await server.stop(true);
  return port!;
}
