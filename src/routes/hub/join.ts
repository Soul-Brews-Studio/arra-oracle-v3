/** POST /api/federation/join: a one-use code for a node token (private address, no token). */
import { t } from 'elysia';
import { HubAuthError, redeemInvite } from '../../arra/hub.ts';
import { peerIp } from '../../arra/net.ts';
import { recordKnock } from '../../arra/door-log.ts';
import { denied, failed } from '../arra/guard.ts';
import { route } from '../route.ts';

export default route('POST /api/federation/join', (app, path) => app.post(path, ({ body, request, set }) => {
  try { return { ok: true, ...redeemInvite(body, peerIp(request)) }; }
  catch (error) {
    if (!(error instanceof HubAuthError)) return failed(set, error);
    recordKnock('stranger');
    return denied(set, error.status, error.message);
  }
}, { body: t.Object({ code: t.String(), label: t.Optional(t.String()), url: t.Optional(t.String()) }), detail: { tags: ['federation'], summary: 'Redeem a one-use invite code for a node token' } }));
