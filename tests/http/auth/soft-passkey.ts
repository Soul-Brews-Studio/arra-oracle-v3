/**
 * A software passkey for tests: a P-256 key in memory that answers WebAuthn create/get the way a
 * phone or Touch ID does (attestation "none", user present + verified). Only what arra's ceremonies
 * read is built: authData, attestationObject, clientDataJSON and an ES256 signature.
 */
import { createHash } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';

const b64u = (b: Uint8Array | ArrayBuffer) => Buffer.from(b instanceof ArrayBuffer ? new Uint8Array(b) : b).toString('base64url');
const sha256 = (b: Uint8Array) => new Uint8Array(createHash('sha256').update(b).digest());
const u32 = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const cat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

/** WebCrypto signs ECDSA as raw r||s; WebAuthn carries ASN.1 DER. */
function derFromRaw(raw: Uint8Array): Uint8Array {
  const int = (x: Uint8Array) => {
    let i = 0;
    while (i < x.length - 1 && x[i] === 0) i++;
    let v = x.slice(i);
    if (v[0] & 0x80) v = cat(new Uint8Array([0]), v);
    return cat(new Uint8Array([0x02, v.length]), v);
  };
  const body = cat(int(raw.slice(0, 32)), int(raw.slice(32)));
  return cat(new Uint8Array([0x30, body.length]), body);
}

export class SoftPasskey {
  private constructor(private keys: CryptoKeyPair, readonly id: Uint8Array, private counter = 0) {}

  static async create(): Promise<SoftPasskey> {
    const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    return new SoftPasskey(keys as CryptoKeyPair, crypto.getRandomValues(new Uint8Array(16)));
  }

  get credentialId() { return b64u(this.id); }

  private async authData(rpId: string, withCredential: boolean): Promise<Uint8Array> {
    const flags = 0x01 | 0x04 | (withCredential ? 0x40 : 0); // UP | UV | AT
    const head = cat(sha256(new TextEncoder().encode(rpId)), new Uint8Array([flags]), u32(++this.counter));
    if (!withCredential) return head;
    const jwk = await crypto.subtle.exportKey('jwk', this.keys.publicKey);
    const cose = new Map<number, number | Uint8Array>([
      [1, 2], [3, -7], [-1, 1],
      [-2, new Uint8Array(Buffer.from(jwk.x!, 'base64url'))],
      [-3, new Uint8Array(Buffer.from(jwk.y!, 'base64url'))],
    ]);
    const idLen = new Uint8Array([this.id.length >> 8, this.id.length & 255]);
    return cat(head, new Uint8Array(16), idLen, this.id, isoCBOR.encode(cose as any));
  }

  private clientData(type: string, challenge: string, origin: string): Uint8Array {
    return new TextEncoder().encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }

  /** navigator.credentials.create() */
  async register(options: { challenge: string; rp: { id: string } }, origin: string) {
    const clientDataJSON = this.clientData('webauthn.create', options.challenge, origin);
    const attestationObject = isoCBOR.encode(new Map<string, unknown>([
      ['fmt', 'none'], ['attStmt', new Map()], ['authData', await this.authData(options.rp.id, true)],
    ]) as any);
    return {
      id: this.credentialId, rawId: this.credentialId, type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64u(clientDataJSON), attestationObject: b64u(attestationObject), transports: ['internal'] },
    };
  }

  /** navigator.credentials.get() */
  async login(options: { challenge: string; rpId: string }, origin: string) {
    const clientDataJSON = this.clientData('webauthn.get', options.challenge, origin);
    const authenticatorData = await this.authData(options.rpId, false);
    const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.keys.privateKey, cat(authenticatorData, sha256(clientDataJSON))));
    return {
      id: this.credentialId, rawId: this.credentialId, type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(authenticatorData), signature: b64u(derFromRaw(raw)) },
    };
  }
}
