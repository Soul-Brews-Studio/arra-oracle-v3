import { AGENTS_ONLY, DEFAULT_VIEWS, defaultTiers } from './defaults.ts';
import { FADE_MODES, SEARCH_MODES, SHARE_PEER_PATTERN, TIER_KEY_PATTERN, type Tier, type TierShare, type Views } from './types.ts';

export type TiersCheck = { ok: true; tiers: Tier[] } | { ok: false; errors: string[] };

const MAX_TIERS = 32;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validate a tier list from a PUT body or a stored setting. Returns the normalised list (ladder order,
 * `order` renumbered 0..n-1, locked tiers keep their locked flag) or every problem found.
 * Rules: unique keys matching ^[a-z0-9-]+$; locked tiers (archive) cannot be removed, renamed or made searchable.
 */
export function validateTiers(input: unknown): TiersCheck {
  const errors: string[] = [];
  if (!Array.isArray(input) || input.length === 0) return { ok: false, errors: ['tiers must be a non-empty array'] };
  if (input.length > MAX_TIERS) return { ok: false, errors: [`at most ${MAX_TIERS} tiers`] };

  const seen = new Set<string>();
  const tiers: Tier[] = [];
  input.forEach((raw, i) => {
    const at = `tiers[${i}]`;
    if (!isObj(raw)) { errors.push(`${at} must be an object`); return; }
    const key = raw.key;
    if (typeof key !== 'string' || !TIER_KEY_PATTERN.test(key) || key.length > 40) {
      errors.push(`${at}.key must match ^[a-z0-9-]+$ (max 40 chars)`); return;
    }
    if (seen.has(key)) { errors.push(`${at}.key "${key}" is not unique`); return; }
    seen.add(key);
    if (typeof raw.label !== 'string' || !raw.label.trim() || raw.label.length > 60) errors.push(`${at}.label must be 1-60 chars`);
    if (typeof raw.color !== 'string' || !raw.color.trim() || raw.color.length > 40) errors.push(`${at}.color must be a colour string`);
    if (typeof raw.enabled !== 'boolean') errors.push(`${at}.enabled must be a boolean`);
    if (!SEARCH_MODES.includes(raw.search as never)) errors.push(`${at}.search must be one of ${SEARCH_MODES.join(', ')}`);
    if (!FADE_MODES.includes(raw.fade as never)) errors.push(`${at}.fade must be one of ${FADE_MODES.join(', ')}`);
    if (raw.order !== undefined && !Number.isFinite(raw.order)) errors.push(`${at}.order must be a number`);
    if (raw.agents_only !== undefined && typeof raw.agents_only !== 'boolean') errors.push(`${at}.agents_only must be a boolean`);
    const shared = shareOf(raw.shared);
    if (shared === null) errors.push(`${at}.shared must be true, false or a list of peer names (^[a-z0-9][a-z0-9-]{0,31}$)`);
    const from = raw.from ?? [];
    if (!Array.isArray(from) || from.some((g) => typeof g !== 'string' || !g.trim() || g.length > 200)) errors.push(`${at}.from must be an array of glob strings`);
    tiers.push({
      key, label: String(raw.label ?? '').trim(), color: String(raw.color ?? '').trim(), order: Number(raw.order ?? i),
      enabled: raw.enabled === true, search: raw.search as Tier['search'], fade: raw.fade as Tier['fade'],
      from: Array.isArray(from) ? from.map((g) => String(g).trim()) : [],
      agents_only: typeof raw.agents_only === 'boolean' ? raw.agents_only : AGENTS_ONLY.includes(key), // lists saved before the field existed
      ...(shared ? { shared } : {}),
      ...(raw.locked === true ? { locked: true } : {}),
      // Kept as it is, so a bad saved `tool` never turns the whole list into the defaults: src/tiers/tools.ts judges it.
      ...(raw.tool !== undefined && raw.tool !== null ? { tool: raw.tool as Tier['tool'] } : {}),
    });
  });

  for (const locked of defaultTiers().filter((t) => t.locked)) {
    const given = tiers.find((t) => t.key === locked.key);
    if (!given) errors.push(`tier "${locked.key}" is locked and cannot be removed or renamed`);
    else if (given.label !== locked.label) errors.push(`tier "${locked.key}" is locked and cannot be renamed`);
    else if (given.search !== locked.search) errors.push(`tier "${locked.key}" is locked: its search stays "${locked.search}"`);
    else if (given.shared) errors.push(`tier "${locked.key}" is locked: it is never shared`);
    else given.locked = true;
  }
  if (errors.length) return { ok: false, errors };

  const sorted = tiers
    .map((t, i) => ({ t, i }))
    .sort((a, b) => a.t.order - b.t.order || a.i - b.i)
    .map(({ t }, order) => ({ ...t, order }));
  return { ok: true, tiers: sorted };
}

/**
 * `shared` as stored: true (every peer), a sorted list of unique peer names, or undefined (not shared: false, missing,
 * an empty list). null = not a valid value.
 */
export function shareOf(v: unknown): TierShare | undefined | null {
  if (v === undefined || v === false) return undefined;
  if (v === true) return true;
  if (!Array.isArray(v) || v.length > 64 || v.some((p) => typeof p !== 'string' || !SHARE_PEER_PATTERN.test(p))) return null;
  return v.length ? [...new Set(v as string[])].sort() : undefined;
}

/** Does this tier's `shared` let `peer` search it. */
export const sharedWith = (shared: TierShare | undefined, peer: string): boolean =>
  shared === true || (Array.isArray(shared) && shared.includes(peer));

export type ViewsCheck = { ok: true; views: Views } | { ok: false; errors: string[] };

/** `{ superseded: { enabled } }`; a missing value means on. Only `enabled` exists. */
export function validateViews(input: unknown): ViewsCheck {
  if (input === undefined || input === null) return { ok: true, views: DEFAULT_VIEWS };
  const sup = isObj(input) && isObj(input.superseded) ? input.superseded : null;
  if (!sup || typeof sup.enabled !== 'boolean') return { ok: false, errors: ['views.superseded.enabled must be a boolean'] };
  return { ok: true, views: { superseded: { enabled: sup.enabled } } };
}
