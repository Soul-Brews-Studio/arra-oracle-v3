/** The Space picker's data, apart from React: the options it draws, their colour and initials, and the avatar row's cut. */

export type SpaceRole = 'self' | 'owner' | 'joined' | 'oracle';
/** One space as /api/v1/arra/spaces answers it, or an organisation (a tenant of this arra) with its note count. */
export interface SpaceInfo { id: string; label: string; docs: number; role: SpaceRole; expired?: boolean }
/** One choice in the picker: "Everything" (`all`, no role) and every space. */
export interface SpaceOption { id: string; label: string; docs: number; role: SpaceRole | null; expired?: boolean }

/**
 * Everything first, then this arra's own spaces, then the organisations. "Everything" counts the notes of EVERY space it
 * stands for: this machine's spaces AND each organisation's. It once summed only the first group (`own`), so a machine
 * whose organisations held most of the notes said "Everything" = "This machine" (2026-12-21).
 */
export function buildSpaceOptions(own: SpaceInfo[], oracles: SpaceInfo[], allLabel: string): SpaceOption[] {
  const docs = [...own, ...oracles].reduce((sum, s) => sum + (Number.isFinite(s.docs) ? s.docs : 0), 0);
  return [{ id: 'all', label: allLabel, docs, role: null, expired: false }, ...own, ...oracles];
}

/** A stable colour per space (from its id, not its place in the list). */
const HUES = [210, 340, 150, 35, 270, 190, 10, 95];
export const hueOf = (id: string) => HUES[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];

/** Up to two letters: "Acme Works" → AW, "blue-river" → BR, "cedar" → C. */
export const initials = (label: string) =>
  label.split(/[\s._:-]+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join('') || '?';
