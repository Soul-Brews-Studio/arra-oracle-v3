// The one plain-language line under a tier's name, built from its settings.
import type { Tier } from '../../api/tiers';

type T = (key: string, params?: Record<string, string | number>) => string;

const SEARCH_KEY = { boost: 'boost', normal: 'normal', ask: 'ask', hidden: 'hidden' } as const;
const FADE_KEY = { never: 'never', slow: 'slow', normal: null, fast: 'fast', none: 'none' } as const;

/** "Boosted in search · never fades · from ψ/memory/resonance/". Normal fading is the default, so it is not said. */
export function summaryParts(tier: Tier, t: T): string[] {
  const parts = [t(`tiers.simple.search.${SEARCH_KEY[tier.search] ?? 'normal'}`)];
  const fade = FADE_KEY[tier.fade];
  if (fade) parts.push(t(`tiers.simple.fade.${fade}`));
  if (tier.agents_only) parts.push(t('tiers.simple.agentsOnly'));
  if (tier.shared) parts.push(t('tiers.simple.shared'));
  if (tier.from.length) parts.push(t('tiers.simple.from', { from: tier.from.join(', ') }));
  else if (tier.key === 'learning') parts.push(t('tiers.simple.fromRest'));
  return parts;
}

export const summaryLine = (tier: Tier, t: T): string => summaryParts(tier, t).join(' · ');
