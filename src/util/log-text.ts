/**
 * What may go on the console. It is the server's log file on disk, read outside every space, so it holds no words of a
 * note and none a caller typed (#3456): ids, counts, timings and lengths only. An error message can quote either one
 * (a JSON parse error, an FTS5 syntax error, an embedder that answers with the text it was sent), so it is never
 * printed whole: `errorForLog` keeps the error's name and code, the parts of the message known to be fixed text, and
 * where in src it was thrown.
 */

/** Fixed text worth keeping: only the listed words are printed, never what stands around them. */
const FIXED = [
  'database is locked', 'database table is locked', 'disk I/O error', 'database disk image is malformed', 'database or disk is full',
  'attempt to write a readonly database', 'fts5: syntax error', 'JSON Parse error', 'fetch failed', 'Unable to connect',
  'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'ENOENT', 'EACCES', 'ENOSPC', 'timed out', 'timeout', 'aborted',
  'missing embeddings array', 'ORACLE_EMBEDDER_URL is unset', 'does not match input count',
];
/** Schema names, at the start of the message only: that is where SQLite puts them. */
const SCHEMA = /^(?:no such table: \w+|(?:UNIQUE|NOT NULL|FOREIGN KEY) constraint failed(?:: \w+\.\w+(?:, \w+\.\w+)*)?)/;
const HTTP_STATUS = /(?:HTTP |API error \()([1-5]\d\d)\b/;
const FRAME = /\/src\/((?:[\w.-]+\/)*[\w.-]+\.ts:\d+)(?::\d+)?\)?$/;

function knownParts(message: string): string[] {
  const schema = SCHEMA.exec(message)?.[0];
  const status = HTTP_STATUS.exec(message)?.[1];
  return [...(schema ? [schema] : []), ...(status ? [`HTTP ${status}`] : []), ...FIXED.filter((text) => message.includes(text))];
}

/** The first place in src the error passed. The message is cut off the stack first: it may hold lines of its own. */
function thrownAt(error: Error): string {
  const stack = error.stack ?? '';
  const start = error.message ? stack.indexOf(error.message) : -1;
  const frames = start < 0 && error.message ? stack.split('\n').slice(-1) : stack.slice(Math.max(0, start) + error.message.length).split('\n');
  for (const line of frames) {
    const at = /^\s*at /.test(line) ? FRAME.exec(line.trim())?.[1] : undefined;
    if (at) return ` at src/${at}`;
  }
  return '';
}

/** An error (or an error message) as one console line without its message: `Error (HTTP 503; 214 chars) at src/x.ts:9`. */
export function errorForLog(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: unknown } | null)?.code;
  const parts = [
    ...(typeof code === 'number' || (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(code)) ? [String(code)] : []),
    ...knownParts(message),
    `${message.length} chars`,
  ];
  const name = error instanceof Error && /^\w{1,60}$/.test(error.name) ? error.name : 'Error';
  return `${name} (${parts.join('; ')})${error instanceof Error ? thrownAt(error) : ''}`;
}

/** A URL or path without its query string and fragment: `?q=...` is what the caller typed. */
export const withoutQuery = (url: string): string => url.replace(/[?#].*$/s, '');

/** A header whose value opens something (a bearer, a space's token, an API key, a cookie), by its name. */
export const isSecretHeader = (name: string): boolean => /authorization|token|cookie|secret|password|api-?key/i.test(name);
