/**
 * An `arra` in a home of its own, for tests of what a person types (cli/src/commands/own.ts). Every program it starts has a made-up HOME and XDG_CONFIG_HOME, none of the
 * shell's own names for an arra, and the preload that refuses the live port.
 */
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const REPO = path.resolve(import.meta.dir, '../..');
/** What a person's shell does not have, or must not lead anywhere: NODE_ENV=test turns parts of the program off. */
const NAMES = /^(?:ORACLE_|ARRA_|NEO_ARRA_|OLLAMA_|DATABASE_URL$|BUN_OPTIONS$|XDG_|NODE_ENV$)/;

export interface Said { code: number; out: string; err: string }
/** `preload`: one more file that every program of this run loads first. */
export interface Options { cwd?: string; env?: Record<string, string>; input?: string; preload?: string }

export interface OwnArra {
  home: string;
  /** Where its own arra lives: `~/arra`. */
  root: string;
  /** The program with these words after `arra`, to its end. */
  arra(words: string[], options?: Options): Promise<Said>;
  /** A line as a person types it into a shell, `arra ...` or anything else: a way back that was printed, for one. */
  type(line: string, options?: Options): Promise<Said>;
  /** The program, still running (`arra mcp`, a run that is stopped in the middle). */
  start(words: string[], options?: Options): Bun.Subprocess<'pipe', 'pipe', 'pipe'>;
  /** Writes a file below the home and returns its place. */
  put(name: string, text: string): string;
  /** The requests to the live port that were refused. */
  refused(): string[];
  /** What each program here finds in its environment, for a test that starts another one itself. */
  environment(extra?: Record<string, string>): Record<string, string>;
}

/**
 * `embedder`: the address of a made-up one. Without it none is found: the usual two ports are asked nothing.
 * `liveServer`: a stand-in (stand-in-server.ts) that answers at the live port, as on a machine that has an arra already. Without it nobody answers there.
 */
export function ownArra(name: string, { embedder, liveServer }: { embedder?: string; liveServer?: string } = {}): OwnArra {
  const home = fs.realpathSync(tempDir(`own-${name}-`)), log = path.join(home, '.refused');
  const environment = (extra: Record<string, string> = {}, preload?: string) => ({
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !NAMES.test(key))) as Record<string, string>,
    HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), NO_COLOR: '1', REFUSED_LOG: log,
    BUN_OPTIONS: `--preload ${path.join(REPO, 'tests/_support/refuse-live-port.ts')}${preload ? ` --preload ${preload}` : ''}`,
    ARRA_EMBEDDERS: embedder ?? 'none',
    ...(liveServer && { LIVE_STAND_IN: liveServer }),
    ...extra,
  });
  const program = [process.execPath, path.join(REPO, 'cli/src/cli.ts')];
  const spawn = (command: string[], { cwd = home, env, preload }: Options = {}) =>
    Bun.spawn(command, { cwd, env: environment(env, preload), stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' });
  const start = (words: string[], options?: Options) => spawn([...program, ...words], options);
  const toItsEnd = async (run: ReturnType<typeof spawn>, input?: string): Promise<Said> => {
    if (input) run.stdin.write(input);
    run.stdin.end();
    const [out, err, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
    return { code, out, err };
  };
  return {
    home, root: path.join(home, 'arra'), start, environment,
    arra: (words, options = {}) => toItsEnd(start(words, options), options.input),
    type(line, options = {}) {
      const bin = tempDir('own-bin-');
      fs.writeFileSync(path.join(bin, 'arra'), `#!/bin/sh\nexec ${program.map((part) => `'${part}'`).join(' ')} "$@"\n`, { mode: 0o755 });
      return toItsEnd(spawn(['sh', '-c', line], { ...options, env: { PATH: `${bin}:${process.env.PATH}`, ...options.env } }), options.input);
    },
    put(file, text) {
      const at = path.join(home, file);
      fs.mkdirSync(path.dirname(at), { recursive: true });
      fs.writeFileSync(at, text);
      return at;
    },
    refused: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
  };
}
