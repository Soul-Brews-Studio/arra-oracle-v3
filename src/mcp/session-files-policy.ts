/**
 * The session transcripts of this machine (~/.claude/projects) belong to its owner. Plugins read them (`oracle-dig`, `sessions`), so core decides who may ask: the owner (stdio, the master
 * token) or an admin. A member token and a paired oracle are refused. This list is the one place that names the tools;
 * tests/build/published-plugins-judged.test.ts finds a new one of a published plugin.
 */
export const SESSION_TOOLS: ReadonlySet<string> = new Set(['oracle_sessions', 'oracle_session_list', 'oracle_session_get', 'oracle_session_search']);
const DIG_TOOL = 'oracle_dig';
const KEYS = ['sessions', 'includeSessions', 'include_sessions'];
/** With `trace` the plugin asks this server itself, with the server's own token and in the default space: the owner's as well. */
const TRACE = 'trace';
/** What oracle_dig takes besides sessions. Anything else could be a new way to ask for them, so it is refused. */
const DIG_KNOWN = new Set(['subject', 'dug_by', 'topic', 'object', 'relation', 'confidence', 'evidence', TRACE, 'as_of_commit', 'as_of_ts', ...KEYS]);
/** Only a plain `false` says no: `"false"`, 0 and null are a plugin's to read as it likes. */
const asks = (value: unknown) => value !== undefined && value !== false;

export const isSessionTool = (name: string | undefined) => !!name && SESSION_TOOLS.has(name);

/** True when this call answers with session transcripts' data, or may, or acts with the server's own token. */
export function readsSessions(name: string | undefined, args?: unknown): boolean {
  if (name !== DIG_TOOL) return isSessionTool(name);
  if (args === undefined || args === null) return false; // an array or a string has only unknown keys
  return Object.entries(args as object).some(([key, value]) => !DIG_KNOWN.has(key) || ((key === TRACE || KEYS.includes(key)) && asks(value)));
}

export const sessionsRefusal = (name: string) =>
  `Error: Tool "${name}" reads this machine's session transcripts, which belong to the owner of this Oracle: master token or admin only.${name === DIG_TOOL ? ' Call it without sessions and without trace, which asks with this server\'s own token.' : ''}`;
