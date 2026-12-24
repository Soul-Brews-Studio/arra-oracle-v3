/** What a command prints for a person to paste into a shell: one that may have nothing set, and a path that may have a space or a quote in it. */
export const quoted = (word: string) => (/^[\w./:,-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`);

/** The command with what it needs from the environment before it. */
export const withEnv = (env: Record<string, string | undefined>, command: string) =>
  [...Object.entries(env).flatMap(([name, value]) => (value === undefined ? [] : [`${name}=${quoted(value)}`])), command].join(' ');
