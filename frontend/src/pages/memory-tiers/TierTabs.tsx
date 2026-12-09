import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { subTabClass, useSubnavClaim, useSubnavSlot, useT } from '@ui-oracle/shared-ui';
import type { Tier, TierCounts } from '../../api/tiers';
import { SUPERSEDED, SUPERSEDED_COLOR, countOf, mainTabs, quietTabs, tierHref } from './tiersModel';
import { tcStyle } from './tierColor';
import './tier-colors.css';

const num = (n: number | null) => (n === null ? '' : n.toLocaleString('en-US'));

function Dot({ color }: { color: string }) {
  return <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full align-[1px]" style={{ background: color }} />;
}

/**
 * The one tab row of /memory (Paper T2): the tiers that are on and Superseded, a divider, Archive muted, then
 * "Edit tiers" on the right. It claims the header tray (SectionNav useSubnavClaim), so the section's own tabs step aside:
 * two rows on the page, the section bar and this: only the tiers, Superseded, Archive and Edit tiers (Nat/lead 2026-12-08). The
 * section's other pages (Dig, a plugin's views) are not on this row; they show with the section's tabs on their own page.
 */
export function TierTabs({ tiers, counts, active, supersededOn }: { tiers: Tier[]; counts: TierCounts | null; active: string; supersededOn: boolean }) {
  const t = useT();
  const slot = useSubnavSlot();
  useSubnavClaim();
  // Colourful tabs (Paper D2): a dot in the tier's colour, the count in its ink, the active tab tinted with it.
  const tab = (key: string, label: string, color: string | null, count: number | null, muted: boolean) => (
    <Link key={key} to={tierHref(key)} role="tab" aria-selected={active === key} aria-current={active === key ? 'page' : undefined}
      data-active={active === key || undefined} data-empty={count === 0 || undefined}
      style={color ? tcStyle(color) : undefined}
      className={`${subTabClass(active === key)} ${color ? 'tt-tab rounded-md px-2.5' : ''} ${muted && active !== key ? '!text-text-muted hover:!text-text-primary' : ''}`}>
      {color && <Dot color={color} />}
      {label}
      {count !== null && <span className={`ml-2 font-mono text-xs ${color ? 'tt-count' : 'text-text-muted'}`}>{num(count)}</span>}
    </Link>
  );
  const row = (
    <div className="flex min-w-max flex-1 items-end gap-5">
      {mainTabs(tiers).map((tier) => tab(tier.key, tier.label, tier.color, countOf(tier.key, counts), false))}
      {supersededOn && tab(SUPERSEDED, t('tiers.superseded'), SUPERSEDED_COLOR, countOf(SUPERSEDED, counts), false)}
      {quietTabs(tiers).length > 0 && <span aria-hidden="true" className="mb-2.5 w-px self-stretch bg-border" />}
      {quietTabs(tiers).map((tier) => tab(tier.key, tier.label, null, null, true))}
      <Link to="/settings/tiers" className="ml-auto shrink-0 whitespace-nowrap pb-2.5 text-sm leading-[18px] text-accent no-underline hover:underline">
        {t('tiers.edit')}
      </Link>
    </div>
  );
  // header layout: the row goes into the header tray. Sidebar layout has no tray, so the row is drawn in the page.
  return slot ? createPortal(row, slot) : <div role="tablist" className="mb-4 overflow-x-auto border-b border-border pt-1" data-tier-tabs-inline>{row}</div>;
}
