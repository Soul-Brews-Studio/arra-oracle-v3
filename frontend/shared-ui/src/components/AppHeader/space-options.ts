/** The Space picker's data, apart from React: the options it draws, their colour and initials, and the avatar row's cut. */

export type SpaceRole = 'self' | 'owner' | 'joined' | 'oracle';
/** One space as /api/v1/arra/spaces answers it, or an organisation (a tenant of this arra) with its note count. */
export interface SpaceInfo { id: string; label: string; docs: number; role: SpaceRole; expired?: boolean }
/** One choice in the picker: "Everything" (`all`, no role) and every space. */
export interface SpaceOption { id: string; label: string; docs: number; role: SpaceRole | null; expired?: boolean }

/**
 * Everything first, then this arra's own spaces, then the organisations. "Everything" counts the notes of EVERY space it
 * stands for: this machine's spaces AND each organisation's. It once summed only the first group, so a machine with
 * 659 notes of its own and 2,176 in its organisations said "Everything 659" beside "This machine 659" (m6, 2026-12-21).
 */
export function buildSpaceOptions(own: SpaceInfo[], oracles: SpaceInfo[], allLabel: string): SpaceOption[] {
  const docs = [...own, ...oracles].reduce((sum, s) => sum + (Number.isFinite(s.docs) ? s.docs : 0), 0);
  return [{ id: 'all', label: allLabel, docs, role: null, expired: false }, ...own, ...oracles];
}

/** A stable colour per space (from its id, not its place in the list). */
const HUES = [210, 340, 150, 35, 270, 190, 10, 95];
export const hueOf = (id: string) => HUES[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];

/** Up to two letters: "Nonsense Matters" → NM, "arthur-visions" → AV, "laris" → L. */
export const initials = (label: string) =>
  label.split(/[\s._:-]+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join('') || '?';

/** Spaces drawn as avatars before the rest go behind "+N" (Everything is drawn too and not counted). */
export const AVATAR_LIMIT = 7;

/**
 * The avatar row: Everything, then up to AVATAR_LIMIT spaces; the rest are `hidden` behind "+N". The chosen space is
 * always drawn, so the ring never hides behind "+N": it takes the last seat when it would otherwise be hidden.
 */
export function avatarRow(options: SpaceOption[], currentId: string, limit = AVATAR_LIMIT): { shown: SpaceOption[]; hidden: SpaceOption[] } {
  const [all, ...spaces] = options;
  if (!all) return { shown: [], hidden: [] };
  if (spaces.length <= limit) return { shown: options, hidden: [] };
  let seats = spaces.slice(0, limit);
  const chosen = spaces.find((s) => s.id === currentId);
  if (chosen && !seats.includes(chosen)) seats = [...seats.slice(0, limit - 1), chosen];
  return { shown: [all, ...seats], hidden: spaces.filter((s) => !seats.includes(s)) };
}

/** Where an arrow key moves focus in a row of `n` avatars (wraps round, like a radio group); null for any other key. */
export function moveFocus(index: number, key: string, n: number): number | null {
  if (n <= 0) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % n;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}
