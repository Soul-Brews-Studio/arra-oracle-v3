/**
 * A login that names no space reads the default one, whatever a plugin makes of "no space named".
 */
import { DEFAULT_TENANT_ID, currentTenantId, runWithTenant } from '@/middleware/tenant.ts';

export const inOneSpace = <T>(run: () => T): T => (currentTenantId() ? run() : runWithTenant(DEFAULT_TENANT_ID, run));
