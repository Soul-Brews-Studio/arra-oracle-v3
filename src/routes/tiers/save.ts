import { t } from 'elysia';
import { currentTiers, commitTiers } from '@/tiers/api.ts';
import { validateTiers, validateViews } from '@/tiers/validate.ts';
import { toolSetErrors } from '@/tiers/tools.ts';
import { route } from '../route.ts';
import { toolAdminRefusal, type ToolAdminOptions } from './tool-admin.ts';

export default route('PUT /api/tiers', (app, path, options: ToolAdminOptions = {}) => app.put(path, ({ body, set, request }) => {
  const now = currentTiers();
  const tiers = body.tiers === undefined ? { ok: true as const, tiers: now.tiers } : validateTiers(body.tiers);
  const views = body.views === undefined ? { ok: true as const, views: now.views } : validateViews(body.views);
  if (body.tiers === undefined && body.views === undefined && body.human_move === undefined) { set.status = 400; return { error: 'invalid tiers', errors: ['send tiers, views or human_move'] }; }
  if (!tiers.ok || !views.ok) {
    set.status = 400;
    return { error: 'invalid tiers', errors: [...(tiers.ok ? [] : tiers.errors), ...(views.ok ? [] : views.errors)] };
  }
  const notAdmin = toolAdminRefusal(options, request, set, tiers.tiers, now.tiers);
  if (notAdmin) return notAdmin;
  const refused = toolSetErrors(tiers.tiers, now.tiers);
  if (refused.length) { set.status = 400; return { error: 'invalid tiers', errors: refused }; }
  return commitTiers(tiers.tiers, views.views, body.human_move);
}, {
  // The shape is checked by validateTiers / validateViews, which name every problem; the schema only requires the wrapper.
  body: t.Object({ tiers: t.Optional(t.Any()), views: t.Optional(t.Any()), human_move: t.Optional(t.Boolean()) }),
  detail: { tags: ['memory'], summary: 'Validate and save the memory tiers, the views, and/or human_move (unique keys, archive locked)' },
}));
