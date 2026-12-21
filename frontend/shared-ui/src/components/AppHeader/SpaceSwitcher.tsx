import { labelOf, useT } from '../../i18n';
import { SpaceDropdown } from './SpaceDropdown';
import { buildSpaceOptions } from './space-options';
import { pickSpace, useSpaces } from './use-spaces';

/**
 * The Space picker (#3110), one component for the sidebar top and the header: a chip naming the current space that opens
 * the list of every space with its note count (the avatar row of 2026-12-21 was taken back the same day). Shown whenever /api/arra/spaces answers
 * (the owner's machine) or another oracle is hosted here. With one space it is a plain read-only chip, so every page
 * still says where its data comes from (Nat 2026-12-06: "แสดงตลอด"). `wrap`: the sidebar's list takes the sidebar width.
 */
export function SpaceSwitcher({ wrap = false }: { wrap?: boolean }) {
  const t = useT();
  const { spaces, oracles, currentId } = useSpaces();
  if (!spaces && oracles.length === 0) return null;
  if ((spaces?.length ?? 0) < 2 && oracles.length === 0) {
    const only = labelOf('space.name', spaces?.[0]?.label ?? 'This machine', t);
    return (
      <div className="flex max-w-[220px] items-center gap-2 rounded-md border border-border bg-bg-card px-2.5 py-1 font-sans text-[12px] text-text-primary" role="status" aria-label={t('space.current', { space: only })} title={t('space.only')}>
        <span className="text-text-secondary">{t('space.label')}</span>
        <span className="truncate font-medium">{only}</span>
      </div>
    );
  }
  const own = (spaces ?? []).map((s) => ({ ...s, label: labelOf('space.name', s.label, t) }));
  const options = buildSpaceOptions(own, oracles, t('space.all'));
  const current = options.find((o) => o.id === currentId) ?? options[0];
  return <SpaceDropdown options={options} currentId={current.id} wrap={wrap} onPick={(id) => pickSpace(id, current)} />;
}
