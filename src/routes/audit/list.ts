/**
 * GET /api/audit: the audit log, one entry per request, newest first (src/storage/audit-read.ts). Read-only.
 * ?before=<id> pages back (the previous page's `next`), ?who=http|mcp|system narrows, ?limit= 1..200 (50).
 * Studio's Audit page (Settings > Audit log) reads it.
 */
import { t } from 'elysia';
import { sqlite } from '../../db/index.ts';
import { readAuditPage } from '../../storage/audit-read.ts';
import { route } from '../route.ts';

const int = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : undefined; };

export default route('GET /api/audit', (app, path) => app.get(path, ({ query }) => readAuditPage(sqlite, {
  before: int(query.before), who: query.who?.trim() || undefined, limit: int(query.limit),
}), {
  query: t.Object({ before: t.Optional(t.String()), who: t.Optional(t.String()), limit: t.Optional(t.String()) }),
  detail: { tags: ['audit'], menu: { group: 'hidden' }, summary: 'Audit log, one entry per request, newest first' },
}));
