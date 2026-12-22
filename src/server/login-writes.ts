/**
 * What an admin's login may write. `tailscale serve` adds the login to everything that person's machines send, so for a write the login alone
 * is not enough: the request comes from a page of this server and says that Studio's own code sent it (ownPageRefusal, src/connect/cross-site.ts).
 * The mark is no secret: it keeps out accidents and programs that do not mean it, and a program that wants to can type it. What must not be
 * done on the strength of a login at all takes the master token, which needs no mark.
 */
import { configuredMcpHttpToken } from '@/mcp/http-auth.ts';
import { ownPageRefusal } from '@/connect/cross-site.ts';

const HOW = ' A login saves only in the Studio this server serves; the command line and a script send the master token.';

type Env = Record<string, string | undefined>;

/** What runs something on this machine or sends something out of it: the index runs, plugin install and uninstall, vault sync and share, snapshots, send. */
export const RUNS_OR_SENDS: ReadonlyArray<RegExp> = [
  /^indexer\/(reindex|start|vaults\/ingest)$/, /^vector\/index\/start$/, /^vault\/sync$/,
  /^plugins\/(install|uninstall)$/, /^arra\/(snapshot\/[^/]+|sync|share|vault)$/, /^send$/,
];
/** The switch: with ARRA_RUNS_TAKE_TOKEN=1 the routes above take the master token and no login starts them. Off by default: a login does, from Studio's own page. */
export const runsTakeToken = (env: Env = process.env): boolean => /^(1|true|on|yes)$/i.test(env.ARRA_RUNS_TAKE_TOKEN?.trim() ?? '');

const TAKES_TOKEN = 'This runs something on the server or sends something out, so it takes the master token as a Bearer. A login does not start it here, and Studio sends no token: use the command line on that machine or an MCP client that holds it.';
const runsOrSends = (request: Request): boolean => {
  const path = new URL(request.url).pathname.toLowerCase().replace(/^\/api\/(v1\/)?/, '').replace(/\/+$/, '');
  return RUNS_OR_SENDS.some((route) => route.test(path));
};

/** Why a login of ARRA_ADMIN_LOGINS may not send this write, or null. Asked only for a caller that has nothing but the login. */
export function loginWriteRefusal(request: Request, env: Env = process.env): string | null {
  if (runsTakeToken(env) && runsOrSends(request)) return configuredMcpHttpToken(env) || env.ARRA_API_KEY?.trim() ? TAKES_TOKEN : `${TAKES_TOKEN} None is set here: set ORACLE_MCP_HTTP_TOKEN.`;
  const refused = ownPageRefusal(request);
  return refused && (/^(GET|HEAD)$/i.test(request.method) ? refused : refused + HOW); // a GET that asks "may I write?" (/api/connect/me), or starts something
}
