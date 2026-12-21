// The one plain-language line under a tier's name, built from its settings.
import type { Tier } from '../../api/tiers';

type T = (key: string, params?: Record<string, string | number>) => string;


/** "Boosted in search · never fades · from ψ/memory/resonance/". Normal fading is the default, so it is not said. */
export function summaryParts(tier: Tier, t: T): string[] {
  // literal keys, so the i18n check can read every one (tests/build/i18n-keys.test.ts)
  const search: Record<string, string> = { boost: t('tiers.simple.search.boost'), normal: t('tiers.simple.search.normal'), ask: t('tiers.simple.search.ask'), hidden: t('tiers.simple.search.hidden') };
  const fades: Record<string, string> = { never: t('tiers.simple.fade.never'), slow: t('tiers.simple.fade.slow'), fast: t('tiers.simple.fade.fast'), none: t('tiers.simple.fade.none') };
  const parts = [search[tier.search] ?? search.normal];
  if (fades[tier.fade]) parts.push(fades[tier.fade]);
  if (tier.agents_only) parts.push(t('tiers.simple.agentsOnly'));
  if (tier.shared === true) parts.push(t('tiers.simple.shared'));
  else if (Array.isArray(tier.shared) && tier.shared.length) parts.push(t('tiers.simple.sharedWith', { peers: tier.shared.join(', ') }));
  if (tier.from.length) parts.push(t('tiers.simple.from', { from: tier.from.join(', ') }));
  else if (tier.key === 'learning') parts.push(t('tiers.simple.fromRest'));
  return parts;
}

export const summaryLine = (tier: Tier, t: T): string => summaryParts(tier, t).join(' · ');
