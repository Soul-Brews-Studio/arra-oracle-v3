import { and, eq, ne, notInArray, or, type SQL } from 'drizzle-orm';
import { switchedOffMenuPaths } from '../catalog/off-menu.ts';
import { menuItems } from '../db/index.ts';
import { scopedSettingKey } from '../db/scoped-settings.ts';
import { spaceIs } from '../db/space-spellings.ts';
import {
  currentTenantId,
  DEFAULT_TENANT_ID,
  isValidTenantId,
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

/** The settings key of a tenant's menu setting: `menu:tenant:<base64url(tenant)>:<key>`. A tenant id may hold ':', so the old
 *  `tenant:<id>:<key>` gave tenant "a" key "b:c" and tenant "a:b" key "c" the same row (#3388); base64url has no ':'.
 *  The `menu:` prefix is one no old key has: without it this key was byte for byte the OLD key of the space whose id is this
 *  id's base64url, so a space read and cleared that other space's saved row. The default tenant keeps the bare key. */
export function menuSettingKey(key: string): string {
  const scoped = scopedSettingKey(key);
  return scoped === key ? key : `menu:${scoped}`;
}

/** True where the id, read as base64url, is another valid space's id: `tenant:<id>:<key>` is then that space's NEW row. */
function isEncodedSpaceId(id: string): boolean {
  const decoded = Buffer.from(id, 'base64url').toString('utf8');
  return decoded !== id && Buffer.from(decoded, 'utf8').toString('base64url') === id && isValidTenantId(decoded);
}

/** The key an earlier build wrote (`tenant:<id>:<key>`), for a read-through of rows saved before #3388; undefined where it was
 *  ambiguous (an id with ':'), where a build between the two forms may have written it for another space (an id that is the
 *  base64url of a space id; reading or nulling it would cross spaces), or the default tenant (its key never changed). A write
 *  never uses it. The id is the canonical lowercased one: a row saved under another case of the id is not carried over. */
export function menuLegacySettingKey(key: string): string | undefined {
  const tenantId = currentTenantId();
  if (!tenantId || tenantId === DEFAULT_TENANT_ID || tenantId.includes(':') || isEncodedSpaceId(tenantId)) return undefined;
  return `tenant:${tenantId}:${key}`;
}

export function menuSourceStateKey(): string {
  const tenantId = currentTenantId();
  return tenantId && tenantId !== DEFAULT_TENANT_ID ? tenantId : DEFAULT_TENANT_ID;
}

/** Every read leaves out the rows of a plugin that is off (src/catalog/off-menu.ts). */
function notSwitchedOffWhere(): SQL | undefined {
  const off = [...switchedOffMenuPaths()];
  return off.length ? or(ne(menuItems.source, 'plugin'), notInArray(menuItems.path, off)) : undefined;
}

/** No tenant header reads (and owns) the default tenant's items only (#3313); every tenant only under all-spaces. */
export function menuVisibleWhere(shown?: SQL): SQL | undefined {
  const base = combineWhere(shown, notSwitchedOffWhere());
  const tenantId = readTenantId();
  if (!tenantId) return base;
  return combineWhere(
    base,
    or(spaceIs(menuItems.tenantId, tenantId), sharedRouteWhere()),
  );
}

export function menuOwnedWhere(base?: SQL): SQL | undefined {
  const tenantId = readTenantId();
  return combineWhere(base, tenantId ? spaceIs(menuItems.tenantId, tenantId) : undefined);
}
