/** The Space picker's data, apart from React: the options it draws, their colour and initials, and the avatar row's cut. */
import { labelOf, type TFunction } from '../../i18n';

export type SpaceRole = 'self' | 'owner' | 'joined' | 'oracle';
/** One space as /api/v1/arra/spaces answers it, or an organisation (a tenant of this arra) with its note count. */
export interface SpaceInfo { id: string; label: string; docs: number; role: SpaceRole; expired?: boolean }
/** One choice in the picker: "Everything" (`all`, no role) and every space. */
export interface SpaceOption { id: string; label: string; docs: number; role: SpaceRole | null; expired?: boolean; unconfirmed?: boolean }

/**
 * Everything first, then this arra's own spaces, then the organisations. "Everything" counts the notes of EVERY space it
 * stands for: this machine's spaces AND each organisation's. It once summed only the first group (`own`), so a machine
 * whose organisations held most of the notes said "Everything" = "This machine" (2026-12-21).
 * `chosen`: the space the requests carry. It is in the list also when the server did not name it, marked `unconfirmed`, and
 * the default space is always there to go back to.
 */
export function buildSpaceOptions(own: SpaceInfo[], oracles: SpaceInfo[], allLabel: string, chosen?: string): SpaceOption[] {
  const sum = (list: SpaceInfo[]) => list.reduce((n, s) => n + (Number.isFinite(s.docs) ? s.docs : 0), 0);
  const options: SpaceOption[] = [{ id: 'all', label: allLabel, docs: sum([...own, ...oracles]), role: null, expired: false }, ...own, ...oracles];
  if (!chosen) return options;
  if (!own.some((s) => s.id === DEFAULT_ID)) options.splice(1, 0, defaultSpace(own.length ? sum(own) : NaN));
  if (options.some((o) => o.id === chosen)) return options;
  const label = chosen === 'self' ? 'This machine' : chosen.replace(/^(?:hub|tenant):/, '');
  return [...options, { id: chosen, label, docs: NaN, role: chosen.startsWith('tenant:') ? 'oracle' : 'joined', unconfirmed: true }];
}

/** The rows of the picker and of the palette, with the names in the reader's language. */
export const spaceRowsOf = (own: SpaceInfo[], oracles: SpaceInfo[], chosen: string, t: TFunction): SpaceOption[] =>
  buildSpaceOptions(own, oracles, t('space.all'), chosen).map((o) => (o.id === 'all' || (o.role === 'oracle') ? o : { ...o, label: labelOf('space.name', o.label, t) }));

/** Picks the server's default space: an empty tenant id, so no tenant and no space rides on the requests. */
export const DEFAULT_ID = 'tenant:';
/** Stands for the server's own spaces where it does not list them to this page. `docs` is NaN when it gave no count. */
export const defaultSpace = (docs: number): SpaceInfo => ({ id: DEFAULT_ID, label: 'Default space', docs, role: 'self' });
/** The space the requests carry: with nothing chosen, the server's default space. */
export function currentSpaceId(tenant: string, space: string): string {
  if (tenant === '*') return 'all';
  if (tenant) return `tenant:${tenant}`;
  return space === 'all' ? DEFAULT_ID : space;
}

/** A stable colour per space (from its id, not its place in the list). */
const HUES = [210, 340, 150, 35, 270, 190, 10, 95];
export const hueOf = (id: string) => HUES[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];

/** Up to two letters: "Acme Works" → AW, "blue-river" → BR, "cedar" → C. */
export const initials = (label: string) =>
  label.split(/[\s._:-]+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join('') || '?';
