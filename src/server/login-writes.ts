/**
 * What an admin's login may write. `tailscale serve` adds the login to everything that person's machines send, so for a write the login alone
 * is not enough: the request comes from a page of this server and says that Studio's own code sent it (ownPageRefusal, src/connect/cross-site.ts).
 * The mark is no secret: it keeps out accidents and programs that do not mean it, and a program that wants to can type it. What must not be
 * done on the strength of a login at all takes the master token, which needs no mark.
 */
import { ownPageRefusal } from '@/connect/cross-site.ts';

const HOW = ' A login saves only in the Studio this server serves; the command line and a script send the master token.';

/** Why a login of ARRA_ADMIN_LOGINS may not send this write, or null. Asked only for a caller that has nothing but the login. */
export function loginWriteRefusal(request: Request): string | null {
  const refused = ownPageRefusal(request);
  return refused && (/^(GET|HEAD)$/i.test(request.method) ? refused : refused + HOW); // a GET that asks "may I write?" (/api/connect/me), or starts something
}
