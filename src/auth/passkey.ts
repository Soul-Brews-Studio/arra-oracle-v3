/**
 * WebAuthn (passkey) ceremonies for arra's owner: Touch ID, Face ID, Windows Hello, a phone or a
 * security key. A passkey is one more way to get the same `oracle_session` cookie password login
 * gives. It needs a secure origin: https (e.g. `tailscale serve --https=<port>`) or localhost, and
 * the passkey is bound to that host name (the RP ID). The same rules as the fleet's other passkey
 * logins (messenger-archive, flood-cam, the PocketBase plugin).
 */
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { addPasskey, listPasskeys, ownerUserId, passkeyFile, touchPasskey } from './passkey-store.ts';

export class PasskeyError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** The page's origin and host, from the browser's Origin header (what WebAuthn signs over). */
export function relyingParty(request: Request): { origin: string; rpId: string } {
  const raw = request.headers.get('origin')
    ?? (() => {
      const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
      const proto = request.headers.get('x-forwarded-proto') ?? new URL(request.url).protocol.replace(':', '');
      return host ? `${proto}://${host}` : null;
    })();
  if (!raw) throw new PasskeyError(400, 'no Origin header');
  const url = new URL(raw);
  const secure = url.protocol === 'https:' || url.hostname === 'localhost';
  if (!secure) {
    throw new PasskeyError(400, `passkeys need https or localhost; this page is ${url.origin}. Serve it with e.g. \`tailscale serve --https=<port> http://127.0.0.1:<port>\``);
  }
  return { origin: url.origin, rpId: url.hostname };
}

// Challenges live 5 minutes, in memory, one use each: a restart only means "try again".
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const challenges = new Map<string, { kind: 'register' | 'login'; rpId: string; expires: number }>();

function remember(challenge: string, kind: 'register' | 'login', rpId: string) {
  const now = Date.now();
  for (const [k, v] of challenges) if (v.expires < now) challenges.delete(k);
  challenges.set(challenge, { kind, rpId, expires: now + CHALLENGE_TTL_MS });
}

function challengeOf(clientDataJSON: string): string {
  try { return JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')).challenge; } catch { return ''; }
}

/** A ceremony that is refused before it is looked at: its challenge is used up as well, so the same answer cannot be sent again. */
export function dropChallenge(response: any): void {
  challenges.delete(challengeOf(response?.response?.clientDataJSON ?? ''));
}

function take(clientDataJSON: string, kind: 'register' | 'login', rpId: string): string {
  const challenge = challengeOf(clientDataJSON);
  const hit = challenges.get(challenge);
  challenges.delete(challenge);
  if (!hit || hit.kind !== kind || hit.rpId !== rpId || hit.expires < Date.now()) {
    throw new PasskeyError(400, 'unknown or expired challenge — start again');
  }
  return challenge;
}

export async function registrationOptions(request: Request, file = passkeyFile()) {
  const { rpId } = relyingParty(request);
  const options = await generateRegistrationOptions({
    rpName: 'ARRA Oracle',
    rpID: rpId,
    userName: 'owner',
    userDisplayName: 'arra owner',
    userID: new Uint8Array(Buffer.from(ownerUserId(file), 'base64url')),
    attestationType: 'none',
    excludeCredentials: listPasskeys(file).filter((k) => k.rpId === rpId).map((k) => ({ id: k.id, transports: k.transports as any })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  remember(options.challenge, 'register', rpId);
  return options;
}

export async function verifyRegistration(request: Request, response: any, label: string, file = passkeyFile()) {
  const { origin, rpId } = relyingParty(request);
  const expectedChallenge = take(response?.response?.clientDataJSON ?? '', 'register', rpId);
  const result = await verifyRegistrationResponse({
    response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true,
  }).catch((e) => { throw new PasskeyError(400, `passkey not accepted: ${e.message}`); });
  if (!result.verified || !result.registrationInfo) throw new PasskeyError(400, 'passkey not verified');
  const info = result.registrationInfo;
  return addPasskey({
    id: info.credential.id,
    publicKey: Buffer.from(info.credential.publicKey).toString('base64url'),
    counter: info.credential.counter,
    transports: info.credential.transports ?? [],
    deviceType: info.credentialDeviceType,
    backedUp: info.credentialBackedUp,
    label: (label || 'passkey').slice(0, 64),
    rpId,
  }, file);
}

export async function loginOptions(request: Request, file = passkeyFile()) {
  const { rpId } = relyingParty(request);
  if (!listPasskeys(file).some((k) => k.rpId === rpId)) throw new PasskeyError(404, `no passkey enrolled for ${rpId}`);
  // No allowCredentials: the browser offers the passkeys it holds for this host (discoverable login).
  const options = await generateAuthenticationOptions({ rpID: rpId, userVerification: 'required' });
  remember(options.challenge, 'login', rpId);
  return options;
}

export async function verifyLogin(request: Request, response: any, file = passkeyFile()) {
  const { origin, rpId } = relyingParty(request);
  const expectedChallenge = take(response?.response?.clientDataJSON ?? '', 'login', rpId);
  const key = listPasskeys(file).find((k) => k.id === response?.id && k.rpId === rpId);
  if (!key) throw new PasskeyError(401, 'this passkey is not enrolled here');
  const result = await verifyAuthenticationResponse({
    response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true,
    credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')), counter: key.counter, transports: key.transports as any },
  }).catch((e) => { throw new PasskeyError(401, `passkey not accepted: ${e.message}`); });
  if (!result.verified) throw new PasskeyError(401, 'passkey not verified');
  touchPasskey(key.id, result.authenticationInfo.newCounter, file);
  return key;
}
