import { t } from 'elysia';
import { currentTiers, commitTiers } from '@/tiers/api.ts';
import { applyTierPatch } from '@/tiers/patch.ts';
import { toolSetErrors } from '@/tiers/tools.ts';
import { route } from '../route.ts';
import { toolAdminRefusal, type ToolAdminOptions } from './tool-admin.ts';

export default route('PATCH /api/tiers/:key', (app, path, options: ToolAdminOptions = {}) => app.patch(path, ({ params, body, set, request }) => {
  const now = currentTiers();
  const result = applyTierPatch(now.tiers, now.views, { key: params.key, ...body });
  if (!result.ok) {
    set.status = 400;
    return { error: 'invalid tier change', errors: result.errors };
  }
  const notAdmin = toolAdminRefusal(options, request, set, result.tiers, now.tiers);
  if (notAdmin) return notAdmin;
  const refused = toolSetErrors(result.tiers, now.tiers);
  if (refused.length) { set.status = 400; return { error: 'invalid tier change', errors: refused }; }
  return { action: result.action, ...commitTiers(result.tiers, result.views) };
}, {
  body: t.Object({
    label: t.Optional(t.String()), color: t.Optional(t.String()), search: t.Optional(t.String()), fade: t.Optional(t.String()),
    from: t.Optional(t.Array(t.String())), enabled: t.Optional(t.Boolean()), agents_only: t.Optional(t.Boolean()), shared: t.Optional(t.Union([t.Boolean(), t.Array(t.String())])), order: t.Optional(t.Number()), remove: t.Optional(t.Boolean()), tool: t.Optional(t.Any()), // checked by toolSetErrors
  }),
  detail: { tags: ['memory'], summary: 'Change one tier (label, color, search, fade, from, enabled, order), create it (new key + label), or remove it; `superseded` takes enabled only' },
}));
