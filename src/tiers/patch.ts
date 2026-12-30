import { validateTiers } from './validate.ts';
import type { Tier, TierShare, Views } from './types.ts';

/** One editor action on one tier: edit fields, move it in the ladder, create it (unknown key) or remove it. */
export interface TierPatch {
  key: string;
  label?: string; color?: string; search?: string; fade?: string; from?: string[];
  enabled?: boolean;
  agents_only?: boolean;
  /** true = every paired oracle, a list = only those peers, false or [] = nobody. */
  shared?: boolean | TierShare;
  /** Position in the ladder (0 = first). The others move over and `order` is renumbered 0..n-1. */
  order?: number;
  remove?: boolean;
  /** The tier's MCP tool; null takes it away. */
  tool?: unknown;
}

export type PatchResult = { ok: true; tiers: Tier[]; views: Views; action: 'patched' | 'created' | 'removed' } | { ok: false; errors: string[] };

const FIELDS = ['label', 'color', 'search', 'fade', 'from', 'enabled', 'agents_only', 'shared', 'order', 'remove', 'tool'] as const;

export function applyTierPatch(tiers: readonly Tier[], views: Views, patch: TierPatch): PatchResult {
  const given = FIELDS.filter((f) => patch[f] !== undefined);
  const list = tiers.map((t) => ({ ...t, from: [...t.from] }));

  // The Superseded view is not a tier: it has a switch and nothing else.
  if (patch.key === 'superseded') {
    const extra = given.filter((f) => f !== 'enabled');
    if (extra.length) return { ok: false, errors: [`"superseded" is a view: only enabled can change (got ${extra.join(', ')})`] };
    if (typeof patch.enabled !== 'boolean') return { ok: false, errors: ['"superseded" needs enabled: true or false'] };
    return { ok: true, tiers: list, views: { superseded: { enabled: patch.enabled } }, action: 'patched' };
  }

  const at = list.findIndex((t) => t.key === patch.key);
  if (patch.remove) {
    if (at < 0) return { ok: false, errors: [`no tier "${patch.key}" to remove`] };
    if (list[at].locked) return { ok: false, errors: [`tier "${patch.key}" is locked and cannot be removed`] };
    list.splice(at, 1);
    return finish(list, views, 'removed');
  }

  let tier: Tier;
  let action: 'patched' | 'created' = 'patched';
  if (at < 0) {
    if (typeof patch.label !== 'string') return { ok: false, errors: [`creating tier "${patch.key}" needs a label`] };
    tier = { key: patch.key, label: patch.label, color: patch.color ?? '#888888', order: 0, enabled: patch.enabled ?? true, agents_only: patch.agents_only ?? false, ...(patch.shared ? { shared: patch.shared } : {}), search: (patch.search ?? 'normal') as Tier['search'], fade: (patch.fade ?? 'normal') as Tier['fade'], from: patch.from ?? [], ...(patch.tool ? { tool: patch.tool as Tier['tool'] } : {}) };
    // a new tier goes above the locked ones unless told where
    const bottom = list.findIndex((t) => t.locked);
    list.splice(patch.order === undefined ? (bottom < 0 ? list.length : bottom) : clamp(patch.order, list.length), 0, tier);
    action = 'created';
  } else {
    tier = list[at];
    if (tier.locked) {
      const extra = given.filter((f) => f !== 'enabled' && f !== 'order' && patch[f] !== (tier as unknown as Record<string, unknown>)[f]);
      if (extra.length) return { ok: false, errors: [`tier "${tier.key}" is locked: only enabled and order can change (got ${extra.join(', ')})`] };
    }
    for (const f of ['label', 'color', 'search', 'fade', 'from', 'enabled', 'agents_only', 'shared', 'tool'] as const) {
      if (patch[f] !== undefined) (tier as unknown as Record<string, unknown>)[f] = patch[f];
    }
    if (patch.order !== undefined) { list.splice(at, 1); list.splice(clamp(patch.order, list.length), 0, tier); }
  }
  return finish(list, views, action);
}

const clamp = (n: number, len: number) => Math.max(0, Math.min(len, Math.trunc(Number.isFinite(n) ? n : len)));

function finish(list: Tier[], views: Views, action: 'patched' | 'created' | 'removed'): PatchResult {
  const checked = validateTiers(list.map((t, order) => ({ ...t, order })));
  return checked.ok ? { ok: true, tiers: checked.tiers, views, action } : { ok: false, errors: checked.errors };
}
