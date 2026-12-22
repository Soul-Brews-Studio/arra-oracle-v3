// ⌘K picks a space by typing (Nat 2026-12-21: "cmd + k should can select tenant by typing"): "arthur" finds that organisation,
// "space" (or "tenant", "พื้นที่") lists them all. A row's path is "#space:<id>"; the palette switches with pickSpace.
import { buildSpaceOptions, labelOf, useSpaces, type SpaceOption } from '@ui-oracle/shared-ui';
import type { PageMatch } from './menuMatch';

const LIST_ALL = ['space', 'spaces', 'tenant', 'tenants', 'org', 'พื้นที่'];
export const SPACE_PREFIX = '#space:';

export function spaceRows(query: string, options: SpaceOption[], currentId: string, t: (k: string, v?: Record<string, string>) => string): PageMatch[] {
  const q = query.trim().toLowerCase();
  if (!q || options.length < 2) return [];
  const section = t('space.label');
  const count = (docs: number) => (Number.isFinite(docs) ? ` · ${docs === 1 ? t('space.notes_one', { n: '1' }) : t('space.notes', { n: docs.toLocaleString() })}` : '');
  const rows = options.map((o) => ({
    section,
    label: `${o.id === currentId ? '✓ ' : ''}${o.label}${count(o.docs)}`,
    path: SPACE_PREFIX + o.id,
    name: o.label.toLowerCase(),
  }));
  const all = LIST_ALL.some((w) => w.startsWith(q) && q.length >= 3) || section.toLowerCase().startsWith(q);
  return rows.filter((r) => all || r.name.includes(q) || r.path.toLowerCase().includes(q)).map(({ section: s, label, path }) => ({ section: s, label, path }));
}

/** The spaces the Space picker shows (same data, same labels), with the current one, for the palette. */
export function usePaletteSpaces(t: (k: string, v?: Record<string, string>) => string): { options: SpaceOption[]; currentId: string } {
  const { spaces, oracles, currentId } = useSpaces();
  const own = (spaces ?? []).map((s) => ({ ...s, label: labelOf('space.name', s.label, t as never) }));
  return { options: own.length || oracles.length ? buildSpaceOptions(own, oracles, t('space.all'), currentId) : [], currentId };
}
