import type { Tier, TierTool, Views } from './types.ts';

/** oracle_remember is nothing but the tool of tier `memory` (#3432). */
const REMEMBER_TOOL: TierTool = {
  verb: 'remember',
  description: 'Remember this / จำไว้: keep a preference, fact or decision someone wants remembered. Use it when you are asked to remember something. For a pattern or lesson learned from work, use oracle_learn instead.',
};

/** Tiers whose new notes come from agents, not from the Studio's New note (Nat 2026-12-08). */
export const AGENTS_ONLY: readonly string[] = ['learning', 'dream'];

/**
 * The shipped ladder (SPEC, Nat 2026-12-08). On: resonance, principle, memory (with its tool oracle_remember, #3432), learning, retro, dream, archive (locked, last).
 * Off until a person switches them on (no tab, not searched, never auto-filled): bible, experience, religion,
 * inbox, handoff. They sit between dream and archive so that archive stays the bottom of the ladder.
 * Folder rules stay few on purpose: a rule moves notes the next time they are resolved.
 */
export function defaultTiers(): Tier[] {
  const t = (key: string, label: string, color: string, rest: Partial<Tier>): Tier => ({
    key, label, color, order: 0, enabled: true, search: 'normal', fade: 'normal', from: [], agents_only: AGENTS_ONLY.includes(key), ...rest,
  });
  const ladder = [
    t('resonance', 'Resonance', '#b8860b', { search: 'boost', fade: 'never', from: ['ψ/memory/resonance/**'] }),
    t('principle', 'Principle', '#a8501f', { search: 'boost', fade: 'never', from: ['ψ/memory/principles/**'] }),
    t('memory', 'Memory', '#2e8b57', { search: 'boost', fade: 'never', tool: { ...REMEMBER_TOOL } }),
    t('learning', 'Learning', '#3b6fb6', {}),
    t('retro', 'Retro', '#7a5ca8', {}),
    t('dream', 'Dream', '#6b7fd7', { search: 'ask', from: ['ψ/writing/dreams/**', 'ψ/memory/dreams/**'] }),
    t('bible', 'Bible', '#8c6d1f', { enabled: false, search: 'boost', fade: 'never' }),
    t('experience', 'Experience', '#2f7d6d', { enabled: false, search: 'boost', fade: 'slow' }),
    t('religion', 'Religion', '#9a4f7a', { enabled: false, search: 'boost', fade: 'never' }),
    t('inbox', 'Inbox', '#8a8f98', { enabled: false, fade: 'none', from: ['ψ/inbox/**'] }),
    t('handoff', 'Handoff', '#c8742c', { enabled: false, fade: 'fast', from: ['ψ/inbox/handoff/**'] }),
    t('archive', 'Archive', '#5c5c5c', { search: 'hidden', fade: 'none', locked: true }),
  ];
  return ladder.map((tier, order) => ({ ...tier, order }));
}

/** Old `type` -> tier (step 3 of the resolution order). Only principle and retro have a tier of their own; the rest is learning. */
export const TYPE_TIER: Readonly<Record<string, string>> = {
  principle: 'principle',
  retro: 'retro',
};

export const DEFAULT_VIEWS: Views = { superseded: { enabled: true } };
