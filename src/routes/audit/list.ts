/**
 * GET /api/audit: the audit log, one entry per request, newest first (src/storage/audit-read.ts). Read-only.
 * ?before=<id> pages back (the previous page's `next`), ?who=http|mcp|system narrows, ?limit= 1..200 (50).
 * Scoped to the caller's space (#3388); X-Oracle-Tenant: * is the store admin's read of every space but the private ones.
 * Studio's Audit page (Settings > Audit log) reads it.
 */
import { t } from 'elysia';
import { sqlite } from '@/db/index.ts';
import { allSpacesActive, activeTenantId } from '@/middleware/tenant.ts';
import { allSpacesDenied } from '@/middleware/all-spaces.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { readAuditPage, type AuditScope } from '@/storage/audit-read.ts';
import { route } from '../route.ts';

const int = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : undefined; };

export default route('GET /api/audit', (app, path) => app.get(path, ({ query, request, set }) => {
  // Own space by default (#3388). Every space (X-Oracle-Tenant: *) is the store admin's read, and never a private space's rows.
  let scope: AuditScope = { tenant: activeTenantId() };
  if (allSpacesActive()) {
    const denied = storeAdminDenied(request) ?? (allSpacesDenied(request.headers) ? { status: 403, error: 'All spaces refused' } : null);
    if (denied) { set.status = denied.status; return { success: false, error: denied.error }; }
    scope = { all: true, exceptSpaces: [...privateSpaces()] };
  }
  return readAuditPage(sqlite, scope, { before: int(query.before), who: query.who?.trim() || undefined, limit: int(query.limit) });
}, {
  query: t.Object({ before: t.Optional(t.String()), who: t.Optional(t.String()), limit: t.Optional(t.String()) }),
  detail: { tags: ['audit'], menu: { group: 'hidden' }, summary: 'Audit log of the caller\'s space, one entry per request, newest first' },
}));
