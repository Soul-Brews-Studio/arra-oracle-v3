// Everything a piece of work puts on the server's console (its log file on disk): every console method, and direct writes to stdout and stderr.
const METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const;

export async function consoleOf(work: () => unknown): Promise<string> {
  const lines: string[] = [];
  const saved = METHODS.map((name) => [name, console[name]] as const);
  const streams = [process.stdout, process.stderr].map((stream) => [stream, stream.write] as const);
  for (const [name] of saved) console[name] = (...args: unknown[]) => { lines.push(args.map((a) => (typeof a === 'string' ? a : Bun.inspect(a))).join(' ')); };
  for (const [stream] of streams) stream.write = ((chunk: unknown) => { lines.push(String(chunk)); return true; }) as typeof stream.write;
  try {
    await work();
    await Bun.sleep(5); // the request log is written after the answer
  } finally {
    for (const [name, method] of saved) console[name] = method;
    for (const [stream, write] of streams) stream.write = write;
  }
  return lines.join('\n');
}
