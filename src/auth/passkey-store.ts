/**
 * Passkeys of this arra's owner, kept as a file like the hub's invites (`<data dir>/auth/passkeys.json`,
 * mode 0600). A passkey is a public key: the file holds no secret that signs anything, but the
 * one-time setup codes are stored only as hashes.
 *
 *   passkeys    credential id, public key (base64url), counter, transports, label, used-at
 *   setupCodes  one-use codes that let a browser enrol its FIRST passkey without a session;
 *               10 minutes, handed out only to a direct localhost request
 */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '../config.ts';

export type StoredPasskey = {
  id: string;            // credential id, base64url
  publicKey: string;     // base64url
  counter: number;
  transports: string[];
  deviceType: string;    // singleDevice | multiDevice
  backedUp: boolean;
  label: string;
  rpId: string;          // the host it was made for: a passkey works only there
  createdAt: string;
  lastUsedAt: string | null;
};
type SetupCode = { hash: string; expiresAt: string; usedAt: string | null };
type State = { userId: string; passkeys: StoredPasskey[]; setupCodes: SetupCode[] };

export const SETUP_CODE_TTL_MS = 10 * 60 * 1000;

export function passkeyFile(dataDir = ORACLE_DATA_DIR): string {
  return path.join(dataDir, 'auth', 'passkeys.json');
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
const hashCode = (code: string) => createHash('sha256').update(code.replace(/\D/g, '')).digest('hex');

export function loadState(file = passkeyFile()): State {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8')) as State;
    return { userId: s.userId, passkeys: s.passkeys ?? [], setupCodes: s.setupCodes ?? [] };
  } catch {
    return { userId: b64(crypto.getRandomValues(new Uint8Array(16))), passkeys: [], setupCodes: [] };
  }
}

export function saveState(state: State, file = passkeyFile()): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function listPasskeys(file = passkeyFile()): StoredPasskey[] {
  return loadState(file).passkeys;
}

export function addPasskey(p: Omit<StoredPasskey, 'createdAt' | 'lastUsedAt'>, file = passkeyFile()): StoredPasskey {
  const state = loadState(file);
  const row: StoredPasskey = { ...p, createdAt: new Date().toISOString(), lastUsedAt: null };
  state.passkeys = state.passkeys.filter((k) => k.id !== p.id).concat(row);
  saveState(state, file);
  return row;
}

export function touchPasskey(id: string, counter: number, file = passkeyFile()): void {
  const state = loadState(file);
  const k = state.passkeys.find((x) => x.id === id);
  if (!k) return;
  k.counter = counter;
  k.lastUsedAt = new Date().toISOString();
  saveState(state, file);
}

/** Removing a passkey is the owner's call from a signed-in session; the row is gone from the file. */
export function removePasskey(id: string, file = passkeyFile()): boolean {
  const state = loadState(file);
  const before = state.passkeys.length;
  state.passkeys = state.passkeys.filter((k) => k.id !== id);
  if (state.passkeys.length === before) return false;
  saveState(state, file);
  return true;
}

/** A fresh 8-digit code, shown once. Only its hash is kept. */
export function createSetupCode(now = new Date(), file = passkeyFile()): { code: string; expiresAt: string } {
  const state = loadState(file);
  const digits = String(randomInt(0, 100_000_000)).padStart(8, '0');
  const code = `${digits.slice(0, 4)}-${digits.slice(4)}`;
  const expiresAt = new Date(now.getTime() + SETUP_CODE_TTL_MS).toISOString();
  state.setupCodes = state.setupCodes.filter((c) => !c.usedAt && Date.parse(c.expiresAt) > now.getTime());
  state.setupCodes.push({ hash: hashCode(code), expiresAt, usedAt: null });
  saveState(state, file);
  return { code, expiresAt };
}

function codeMatches(stored: string, code: string): boolean {
  const a = Buffer.from(stored, 'hex');
  const b = Buffer.from(hashCode(code), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** True when the code is live; `spend` marks it used (after a passkey was really added). */
export function checkSetupCode(code: string, spend: boolean, now = new Date(), file = passkeyFile()): boolean {
  if (!code || code.replace(/\D/g, '').length !== 8) return false;
  const state = loadState(file);
  const hit = state.setupCodes.find((c) => !c.usedAt && Date.parse(c.expiresAt) > now.getTime() && codeMatches(c.hash, code));
  if (!hit) return false;
  if (spend) { hit.usedAt = now.toISOString(); saveState(state, file); }
  return true;
}

export function ownerUserId(file = passkeyFile()): string {
  const state = loadState(file);
  if (!fs.existsSync(file)) saveState(state, file);
  return state.userId;
}
