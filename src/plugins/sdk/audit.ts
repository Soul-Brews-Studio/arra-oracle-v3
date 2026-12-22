/**
 * `host.audit.write(event)` (#3153): one row in `audit_log` (src/storage/audit-log.ts), the table the Studio's audit page
 * and `GET /api/audit` read. `who` is `plugin:<name>` and a plugin cannot choose it: the actor of a human decision
 * goes inside `what` (memory-tiers writes `{ type: 'memory_consolidation.approve', who, ... }` as JSON). `what` is a string or an
 * object (stored as JSON), at most 16 KiB. The write goes through core's connection, so it is core's table and core's
 * indexes; a plugin never needs `host.db` write on `audit_log` (it would be refused: not a table the plugin owns).
 */
import { activeTenantId } from '@/middleware/tenant.ts';
import type { HostAudit } from './types.ts';

export const MAX_AUDIT_WHAT = 16 * 1024;

export function createHostAudit(plugin: string): HostAudit {
  return {
    write: async (event) => {
      const what = typeof event?.what === 'string' ? event.what : event?.what && typeof event.what === 'object' ? JSON.stringify(event.what) : '';
      if (!what) throw new Error('host.audit.write needs a non-empty "what" (a string or an object)');
      if (what.length > MAX_AUDIT_WHAT) throw new Error(`host.audit.write: "what" is ${what.length} characters, the limit is ${MAX_AUDIT_WHAT}`);
      const [{ db }, { auditLog }] = await Promise.all([import('@/db/index.ts'), import('@/storage/audit-log.ts')]);
      const row = db.insert(auditLog).values({ who: `plugin:${plugin}`, what, when: Date.now(), requestId: event.requestId ?? null, tenantId: activeTenantId() }).returning({ id: auditLog.id }).get();
      return { id: row.id };
    },
  };
}
