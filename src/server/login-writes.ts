/**
 * What an admin's login may write. `tailscale serve` adds the login to everything that person's machines send, so for a write the login alone
 * is not enough: the request comes from a page of this server and says that Studio's own code sent it (ownPageRefusal, src/connect/cross-site.ts).
 * The mark is no secret: it keeps out accidents and programs that do not mean it, and a program that wants to can type it. What must not be
 * done on the strength of a login at all takes the master token, which needs no mark.
 */
import { configuredMcpHttpToken } from '@/mcp/http-auth.ts';
import { ownPageRefusal } from '@/connect/cross-site.ts';
import { isAdminRequest } from '@/connect/identity.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';

const HOW = ' A login saves only in the Studio this server serves; the command line and a script send the master token.';

type Env = Record<string, string | undefined>;

/**
 * What runs something on this machine, sends something out of it, or saves an address that the text of notes and questions is sent to, as `METHOD path`:
 * index runs; a plugin installed or removed (one switched on: loginPluginRefusal below); the vault, snapshots and hubs; send; an embedding service,
 * and which one is used: the primary one, or removing one, after which another takes its place.
 * The reranker, the language model, the gateway and a plugin's proxy target have no route: they are set where the server starts.
 */
export const RUNS_OR_SENDS: ReadonlyArray<RegExp> = [
  /^POST indexer\/(reindex|start|vaults\/ingest)$/, /^POST vector\/index\/start$/, /^POST vault\/sync$/,
  /^POST plugins\/(install|uninstall)$/,
  /^POST arra\/(snapshot\/[^/]+|sync|share|vault|join|retire|hub(\/(invite|revoke))?|hubs\/leave)$/, /^(GET|HEAD) arra\/discover$/, /^POST send$/,
  /^POST vector\/config\/[^/]+\/primary$/, /^DELETE vector\/(config|collections|embedders)\/[^/]+$/,
  /^PATCH vector\/config$/, /^POST vector\/config\/(?!reload$)[^/]+$/, /^PUT vector\/config\/[^/]+$/, /^POST vector\/(collections|embedders\/register|providers\/test)$/,
];
/** The switch: with ARRA_RUNS_TAKE_TOKEN=1 the routes above take the master token and no login opens them. Off by default: a login does, from Studio's own page. */
export const runsTakeToken = (env: Env = process.env): boolean => /^(1|true|on|yes)$/i.test(env.ARRA_RUNS_TAKE_TOKEN?.trim() ?? '');

const NO_LOGIN = 'A login does not open it here, and Studio sends no token: use the command line on that machine or an MCP client that holds it.';
const TAKES_TOKEN = `This runs something on the server, sends something out or sets where text is sent, so it takes the master token as a Bearer. ${NO_LOGIN}`;
export const runsOrSends = (request: Request): boolean => {
  const path = new URL(request.url).pathname.toLowerCase().replace(/^\/api\/(v1\/)?/, '').replace(/\/+$/, '');
  return RUNS_OR_SENDS.some((route) => route.test(`${request.method.toUpperCase()} ${path}`));
};

const noneSet = (env: Env): string => configuredMcpHttpToken(env) || env.ARRA_API_KEY?.trim() ? '' : ' None is set here: set ORACLE_MCP_HTTP_TOKEN.';

/** Why a login of ARRA_ADMIN_LOGINS may not send this write, or null. Asked only for a caller that has nothing but the login. */
export function loginWriteRefusal(request: Request, env: Env = process.env): string | null {
  if (runsTakeToken(env) && runsOrSends(request)) return TAKES_TOKEN + noneSet(env);
  const refused = ownPageRefusal(request);
  return refused && (/^(GET|HEAD)$/i.test(request.method) ? refused : refused + HOW); // a GET that asks "may I write?" (/api/connect/me), or starts something
}

/**
 * The same switch for a plugin's own: a change that starts a plugin with code of its own (`starts`, src/catalog/turn-on.ts), or saves a free-text
 * setting (`text`), which may be the address of a service. Off, and on for a plugin that brings only pages and menu entries, stay with the login.
 */
export function loginPluginRefusal(request: Request, starts: () => string[], text: () => string[] = () => [], env: Env = process.env): string | null {
  if (!runsTakeToken(env) || holdsMasterToken(request.headers, env) || !isAdminRequest(request, env)) return null;
  const code = starts();
  if (code.length) return `Not switched on: this plugin runs its own code here (${code.join(', ')}), so it takes the master token as a Bearer. ${NO_LOGIN}${noneSet(env)}`;
  const settings = text();
  return settings.length ? `Not saved: this setting is free text and may name the address text is sent to (${settings.join(', ')}), so it takes the master token as a Bearer. ${NO_LOGIN}${noneSet(env)}` : null;
}
