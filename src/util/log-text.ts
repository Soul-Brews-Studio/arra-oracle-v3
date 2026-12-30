import { createHash } from 'node:crypto';

/**
 * What may go on the console. It is the server's log file on disk, read outside every space, so it holds no words of a
 * note and none a caller typed (#3456): hashes of note ids, counts, timings and lengths only. An error message can quote either one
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

/** Any caller may name itself with this header, so our own checks can be told from others in the log. A label only: it gives no right and nothing decides by it. */
export const CALLER_HEADER = 'x-oracle-caller';
/** The label for the log line, `invalid` for anything but 1 to 32 letters, digits and `._:-` (never the text itself), undefined without the header. */
export function callerLabel(headers: Headers): string | undefined {
  const given = headers.get(CALLER_HEADER);
  return given === null ? undefined : /^[A-Za-z0-9._:-]{1,32}$/.test(given) ? given : 'invalid';
}

/** A note on the console: a short hash of its id, because an id is made of the note's first words. The real ids are in search_log. */
export const noteRef = (id: string): string => `note:${createHash('sha256').update(id).digest('hex').slice(0, 12)}`;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOTE_PATH = /^(\/api(?:\/v\d+)?\/(?:doc|documents|learn|supersede\/chain)\/)([^/]+)/;
const refOf = (segment: string): string => { try { return noteRef(decodeURIComponent(segment)); } catch { return noteRef(segment); } };

/** A request path without note ids: the id of a note route, and elsewhere every part that is encoded or long, is printed as its hash. */
export function pathForLog(pathname: string): string {
  const path = withoutQuery(pathname).replace(NOTE_PATH, (_all, route: string, id: string) => route + refOf(id));
  return path.split('/').map((part) => (UUID.test(part) || /^note:[0-9a-f]{12}$/.test(part) || (part.length <= 30 && !part.includes('%')) ? part : refOf(part))).join('/');
}
