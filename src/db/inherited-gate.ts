/**
 * The sign-in lock of a space that an earlier build saved under another case of the space id (#3388).
 *
 * Settings are not carried over between spellings of an id (a vault repo or a gist url must be saved again), with one
 * exception: the lock in front of a space must not vanish because its id is now lowercased. While the space's own lock
 * is not on, a lock that was turned on under an old spelling (`Blue` for `blue`) still applies, with that spelling's
 * password and local-bypass flag. An own `auth_enabled` row that says `false` or holds no value does not lift it: it
 * may date from when `blue` was a different space. The first save of a lock setting by the space copies the lock to its
 * own keys and records GATE_SAVED_KEY (src/db/scoped-settings.ts); the old rows are read no more. Nothing is moved or deleted.
 *
 * It can only close: an old row is read only where it says `auth_enabled = true`. Where two old spellings both turned a
 * lock on, nobody can say whose password is the space's, so the space is locked, local bypass is off, and no password
 * signs in until the lock is saved again: sign in with an enrolled passkey (a store admin can enrol one) and save a new
 * password. The master token alone does not open the settings of a locked space. The default space takes no lock from a `Default` spelling: it has
 * always been reachable with no header, so its own keys are the only place its lock was ever set.
 */
import { eq, like } from 'drizzle-orm';
import { db, settings } from './index.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';

export const GATE_KEYS = ['auth_enabled', 'auth_local_bypass', 'auth_password_hash'] as const;
export type GateKey = typeof GATE_KEYS[number];
export type Gate = Record<GateKey, string | null>;

/** Own setting of a space, `true` once it saved a lock setting under the one-spelling rule: its lock is its own from then on. */
export const GATE_SAVED_KEY = 'auth_gate_saved';

export const isGateKey = (key: string): key is GateKey => (GATE_KEYS as readonly string[]).includes(key);

const prefixOf = (spelling: string) => `tenant:${Buffer.from(spelling, 'utf8').toString('base64url')}:`;

/** Old spellings of `tenantId` under which a lock was turned on. */
function lockedSpellings(tenantId: string): string[] {
  const rows = db.select({ key: settings.key, value: settings.value }).from(settings).where(like(settings.key, 'tenant:%:auth_enabled')).all();
  const found: string[] = [];
  for (const row of rows) {
    if (row.value !== 'true') continue;
    const segment = row.key.slice('tenant:'.length, -':auth_enabled'.length);
    const spelling = Buffer.from(segment, 'base64url').toString('utf8');
    if (prefixOf(spelling) + 'auth_enabled' !== row.key) continue; // not a key this module's writer could have made
    if (spelling !== tenantId && canonicalSpaceId(spelling) === tenantId) found.push(spelling);
  }
  return found.sort();
}

/** The lock an old spelling of this (canonical, non-default) space left, or null. The caller decides whether it is still in force. */
export function inheritedGate(tenantId: string): Gate | null {
  const spellings = lockedSpellings(tenantId);
  if (spellings.length === 0) return null;
  if (spellings.length > 1) return { auth_enabled: 'true', auth_local_bypass: 'false', auth_password_hash: null };
  const read = (key: GateKey) => db.select({ value: settings.value }).from(settings).where(eq(settings.key, prefixOf(spellings[0]) + key)).get()?.value ?? null;
  return { auth_enabled: 'true', auth_local_bypass: read('auth_local_bypass'), auth_password_hash: read('auth_password_hash') };
}
