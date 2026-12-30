import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useSubnavClaim, useSubnavSlot, useT } from '@ui-oracle/shared-ui';
import type { Tier, TierCounts } from '../../api/tiers';
import { SUPERSEDED, SUPERSEDED_COLOR, countOf, mainTabs, quietTabs, tierHref } from './tiersModel';
import { tcStyle } from './tierColor';
import './tier-colors.css';

// `!` on every colour: index.css's unlayered `a { color: inherit }` beats a utility class on a link itself.
const PILL = 'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md py-1.5 text-sm leading-[18px] transition-colors duration-150 '
  + 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent';
const OFF = 'hover:bg-text-primary/[5%] hover:!text-text-primary';

/**
 * The one tab row of /memory (Paper T2): the tiers that are on and Superseded, then at the right end Archive, muted, with
 * "Edit tiers"; the two stay together when the row needs a second line. It claims the header tray (SectionNav
 * useSubnavClaim), so the section's own tabs step aside: two rows on the page, the section bar and this: only the tiers,
 * Superseded, Archive and Edit tiers (Nat/lead 2026-12-08). The section's other pages (Dig, a plugin's views) are not on this
 * row; they show with the section's tabs on their own page.
 */
export function TierTabs({ tiers, counts, active, supersededOn }: { tiers: Tier[]; counts: TierCounts | null; active: string; supersededOn: boolean }) {
  const t = useT();
  const slot = useSubnavSlot();
  // Header layout: the row goes into the header tray, one line high. Sidebar layout has no tray and a narrower page: the row is
  // drawn in the page, a little tighter, on two lines when it needs them.
  const wraps = !slot;
  const pill = `${PILL} ${wraps ? 'px-2' : 'px-2.5'}`;
  const inPage = useRef<HTMLDivElement>(null);
  const here = useRef<HTMLAnchorElement>(null);
  useSubnavClaim();
  // On a phone the row in the page scrolls sideways: the tab you are on stands in its middle (the header tray does this itself).
  useEffect(() => {
    const [box, on] = [inPage.current, here.current];
    if (box && on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [active, counts]);
  // Colourful tabs (Paper D2): a dot in the tier's colour, the count in its ink, the active tab tinted with it. A tier with
  // no notes shows its name alone, one tone back: no row of zeros that reads as news.
  const tab = (key: string, label: string, color: string | null, count: number | null) => {
    const on = active === key;
    return (
      <Link key={key} ref={on ? here : undefined} to={tierHref(key)} role="tab" aria-selected={on} aria-current={on ? 'page' : undefined}
        data-active={on || undefined} data-empty={count === 0 || undefined} style={color ? tcStyle(color) : undefined}
        className={`${pill} ${color ? 'tt-tab' : ''} ${on ? `font-semibold !text-text-primary ${color ? '' : 'bg-text-primary/[8%]'}` : `${OFF} ${color && count !== 0 ? '!text-text-secondary' : '!text-text-muted'}`}`}>
        {color && <span aria-hidden="true" className="tt-dot inline-block size-2 rounded-full" />}
        {label}
        {!!count && <span className="tt-count text-xs font-normal tabular-nums">{count.toLocaleString('en-US')}</span>}
      </Link>
    );
  };
  const row = (
    <div className={`flex min-w-max flex-1 items-center gap-0.5 pb-1.5 ${wraps ? 'sm:min-w-0 sm:flex-wrap' : ''}`} data-tier-tabs>
      {mainTabs(tiers).map((tier) => tab(tier.key, tier.label, tier.color, countOf(tier.key, counts)))}
      {supersededOn && tab(SUPERSEDED, t('tiers.superseded'), SUPERSEDED_COLOR, countOf(SUPERSEDED, counts))}
      <span className="ml-auto inline-flex items-center gap-0.5">
        {quietTabs(tiers).map((tier) => tab(tier.key, tier.label, null, null))}
        <Link to="/settings/tiers" className={`${pill} !text-accent hover:!underline`}>{t('tiers.edit')}</Link>
      </span>
    </div>
  );
  return slot ? createPortal(row, slot) : (
    <div ref={inPage} role="tablist" className="relative mb-4 overflow-x-auto border-b border-border" data-tier-tabs-inline>{row}</div>
  );
}
