import { activeOrigin } from '../../host';
import { labelOf, useT } from '../../i18n';
import { SpaceDropdown } from './SpaceDropdown';
import { DEFAULT_ID, spaceRowsOf } from './space-options';
import { pickSpace, useSpaces } from './use-spaces';

/**
 * The Space picker (#3110), one component for the sidebar top and the header: a chip naming the current space that opens
 * the list of every space with its note count (the avatar row of 2026-12-21 was taken back the same day). Where the server does not
 * list its own spaces to this page, its default space is offered and, on a Studio of another address, one line says where the list is. With one space it is a plain read-only chip, so every page
 * still says where its data comes from (Nat 2026-12-06: "แสดงตลอด"). `wrap`: the sidebar's list takes the sidebar width.
 */
export function SpaceSwitcher({ wrap = false }: { wrap?: boolean }) {
  return <SpacePicker {...useSpaces()} wrap={wrap} />;
}

/** `currentId` is what the requests carry; the chip and the ticked row say that, whatever the lists answered. */
export function SpacePicker({ spaces, oracles, listed, currentId, wrap }: ReturnType<typeof useSpaces> & { wrap: boolean }) {
  const t = useT();
  if (!spaces && oracles.length === 0) return null;
  const own = spaces ?? [];
  const note = !listed && activeOrigin !== window.location.origin ? t('space.onlyThere', { host: activeOrigin }) : undefined;
  const single = own.length + oracles.length < 2;
  if (!note && single && oracles.length === 0 && (currentId === DEFAULT_ID || own.some((s) => s.id === currentId))) {
    const only = labelOf('space.name', own[0]?.label ?? 'This machine', t);
    return (
      <div className="flex max-w-[220px] items-center gap-2 rounded-md border border-border bg-bg-card px-2.5 py-1 font-sans text-[12px] text-text-primary" role="status" aria-label={t('space.current', { space: only })} title={t('space.only')}>
        <span className="text-text-secondary">{t('space.label')}</span>
        <span className="truncate font-medium">{only}</span>
      </div>
    );
  }
  const options = spaceRowsOf(own, oracles, currentId, t).filter((o) => !single || o.id !== 'all' || currentId === 'all');
  return <SpaceDropdown note={note} options={options} currentId={currentId} wrap={wrap} onPick={pickSpace} />;
}
