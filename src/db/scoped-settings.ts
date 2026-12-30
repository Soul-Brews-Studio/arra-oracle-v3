import { eq } from 'drizzle-orm';
import { GIVEN_BACK_KEY } from '../indexer/given-back.ts';
import { db, settings } from './index.ts';
import { currentTenantId, DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { GATE_KEYS, GATE_SAVED_KEY, inheritedGate, isGateKey, type Gate } from './inherited-gate.ts';

function encodeTenantSegment(tenantId: string): string {
  return Buffer.from(tenantId, 'utf8').toString('base64url');
}

export function scopedSettingKey(key: string, tenantId = currentTenantId()): string {
  if (!tenantId || tenantId === DEFAULT_TENANT_ID) return key;
  return `tenant:${encodeTenantSegment(tenantId)}:${key}`;
}

const own = (key: string) => db.select().from(settings).where(eq(settings.key, scopedSettingKey(key))).get();

const ownLockOn = () => own('auth_enabled')?.value === 'true';

/** The lock an old spelling of the current space's id turned on, until the space saves a lock setting itself (src/db/inherited-gate.ts). */
function oldSpellingLock(): Gate | null {
  const tenantId = currentTenantId();
  if (!tenantId || tenantId === DEFAULT_TENANT_ID || own(GATE_SAVED_KEY)?.value === 'true') return null;
  return inheritedGate(tenantId);
}

/**
 * That lock, where it is the one in force: the space's own lock is not on. A refusal follows the space, so an own
 * `auth_enabled` row that is NULL or `false` does not lift it: such a row may be older than the one-spelling rule, from
 * when `blue` was another space than the locked `Blue`. Only a save made since (GATE_SAVED_KEY) does.
 */
function gateFromOldSpelling(): Gate | null {
  return ownLockOn() ? null : oldSpellingLock();
}

export function getScopedSetting(key: string): string | null {
  if (isGateKey(key)) {
    const gate = gateFromOldSpelling();
    if (gate) return gate[key];
  }
  return own(key)?.value ?? null;
}

function write(key: string, value: string | null): void {
  if (key === GIVEN_BACK_KEY) throw new Error('This setting is written by `notes give-back` only'); // a person's decision (src/indexer/given-back.ts)
  db.insert(settings)
    .values({ key: scopedSettingKey(key), value, updatedAt: Date.now() })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value, updatedAt: Date.now() },
    })
    .run();
}

export function setScopedSetting(key: string, value: string | null): void {
  // The first save of a lock setting makes the lock the space's own: the three values are written under its own keys
  // (auth_enabled last, which ends the read of the old spelling), then the save itself applies.
  // From then on the lock is the space's own choice (GATE_SAVED_KEY), also when the save turns it off.
  const old = isGateKey(key) ? oldSpellingLock() : null;
  if (old && !ownLockOn()) for (const name of [...GATE_KEYS].reverse()) write(name, old[name]);
  if (old) write(GATE_SAVED_KEY, 'true');
  write(key, value);
}
