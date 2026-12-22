import { and, eq, or, type SQL } from 'drizzle-orm';
import { menuItems } from '../db/index.ts';
import { scopedSettingKey } from '../db/scoped-settings.ts';
import {
  currentTenantId,
  DEFAULT_TENANT_ID,
  readTenantId,
  tenantIdForWrite,
} from '../middleware/tenant.ts';

function combineWhere(...conditions: Array<SQL | undefined>): SQL | undefined {
  const active = conditions.filter((condition): condition is SQL => condition !== undefined);
  if (active.length === 0) return undefined;
  if (active.length === 1) return active[0];
  return and(...active);
}

function sharedRouteWhere(): SQL | undefined {
  return and(eq(menuItems.tenantId, DEFAULT_TENANT_ID), eq(menuItems.source, 'route'));
}

export function menuTenantIdForWrite(): string {
  return tenantIdForWrite();
}

/** The settings key of a tenant's menu setting: `tenant:<base64url(tenant)>:<key>`. A tenant id may hold ':', so the old
 *  `tenant:<id>:<key>` gave tenant "a" key "b:c" and tenant "a:b" key "c" the same row (#3388); base64url has no ':'. */
export function menuSettingKey(key: string): string {
  return scopedSettingKey(key);
}

/** The key an earlier build wrote (`tenant:<id>:<key>`), for a read-through of rows saved before #3388; undefined where it was
 *  ambiguous (an id with ':') or the default tenant (its key never changed). A write never uses it. */
export function menuLegacySettingKey(key: string): string | undefined {
  const tenantId = currentTenantId();
  return tenantId && tenantId !== DEFAULT_TENANT_ID && !tenantId.includes(':') ? `tenant:${tenantId}:${key}` : undefined;
}

export function menuSourceStateKey(): string {
  const tenantId = currentTenantId();
  return tenantId && tenantId !== DEFAULT_TENANT_ID ? tenantId : DEFAULT_TENANT_ID;
}

/** No tenant header reads (and owns) the default tenant's items only (#3313); every tenant only under all-spaces. */
export function menuVisibleWhere(base?: SQL): SQL | undefined {
  const tenantId = readTenantId();
  if (!tenantId) return base;
  return combineWhere(
    base,
    or(eq(menuItems.tenantId, tenantId), sharedRouteWhere()),
  );
}

export function menuOwnedWhere(base?: SQL): SQL | undefined {
  const tenantId = readTenantId();
  return combineWhere(base, tenantId ? eq(menuItems.tenantId, tenantId) : undefined);
}
