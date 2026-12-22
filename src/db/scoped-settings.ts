import { eq } from 'drizzle-orm';
import { db, settings } from './index.ts';
import { currentTenantId, DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { GATE_KEYS, inheritedGate, isGateKey, type Gate } from './inherited-gate.ts';

function encodeTenantSegment(tenantId: string): string {
  return Buffer.from(tenantId, 'utf8').toString('base64url');
}

export function scopedSettingKey(key: string, tenantId = currentTenantId()): string {
  if (!tenantId || tenantId === DEFAULT_TENANT_ID) return key;
  return `tenant:${encodeTenantSegment(tenantId)}:${key}`;
}

const own = (key: string) => db.select().from(settings).where(eq(settings.key, scopedSettingKey(key))).get();

/** The sign-in lock an old spelling of the current space's id left, while the space has none of its own (src/db/inherited-gate.ts). */
function gateFromOldSpelling(): Gate | null {
  const tenantId = currentTenantId();
  if (!tenantId || tenantId === DEFAULT_TENANT_ID || own('auth_enabled')) return null;
  return inheritedGate(tenantId);
}

export function getScopedSetting(key: string): string | null {
  if (isGateKey(key)) {
    const gate = gateFromOldSpelling();
    if (gate) return gate[key];
  }
  return own(key)?.value ?? null;
}

function write(key: string, value: string | null): void {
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
  const gate = isGateKey(key) ? gateFromOldSpelling() : null;
  if (gate) for (const name of [...GATE_KEYS].reverse()) write(name, gate[name]);
  write(key, value);
}
