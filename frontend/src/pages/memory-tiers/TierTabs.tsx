import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { labelOf, subTabClass, useSections, useSubnavClaim, useSubnavSlot, useT } from '@ui-oracle/shared-ui';
import type { Tier, TierCounts } from '../../api/tiers';
import { SUPERSEDED, SUPERSEDED_COLOR, countOf, mainTabs, quietTabs, tierHref } from './tiersModel';

const num = (n: number | null) => (n === null ? '' : n.toLocaleString('en-US'));

function Dot({ color }: { color: string }) {
  return <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full align-[1px]" style={{ background: color }} />;
}

/**
 * The one tab row of /memory (Paper T2): the tiers that are on and Superseded, a divider, Archive muted, then
 * "Edit tiers" on the right. It claims the header tray (SectionNav useSubnavClaim), so the section's own tabs step aside:
 * two rows on the page, the section bar and this. The section's other pages (Dig, the map views) follow the quiet tabs.
 */
export function TierTabs({ tiers, counts, active, supersededOn }: { tiers: Tier[]; counts: TierCounts | null; active: string; supersededOn: boolean }) {
  const t = useT();
  const slot = useSubnavSlot();
  const sections = useSections();
  useSubnavClaim();
  if (!slot) return null;
  const others = (sections.find((s) => s.key === 'memory')?.tabs ?? []).filter((tab) => tab.path.split('?')[0] !== '/memory');
  const tab = (key: string, label: string, color: string | null, count: number | null, muted: boolean) => (
    <Link key={key} to={tierHref(key)} role="tab" aria-selected={active === key} aria-current={active === key ? 'page' : undefined}
      className={`${subTabClass(active === key)} ${muted && active !== key ? '!text-text-muted hover:!text-text-primary' : ''}`}>
      {color && <Dot color={color} />}
      {label}
      {count !== null && <span className="ml-2 font-mono text-xs text-text-muted">{num(count)}</span>}
    </Link>
  );
  return createPortal(
    <div className="flex min-w-max flex-1 items-end gap-5">
      {mainTabs(tiers).map((tier) => tab(tier.key, tier.label, tier.color, countOf(tier.key, counts), false))}
      {supersededOn && tab(SUPERSEDED, t('tiers.superseded'), SUPERSEDED_COLOR, countOf(SUPERSEDED, counts), false)}
      {quietTabs(tiers).length > 0 && <span aria-hidden="true" className="mb-2.5 w-px self-stretch bg-border" />}
      {quietTabs(tiers).map((tier) => tab(tier.key, tier.label, null, null, true))}
      {others.length > 0 && <span aria-hidden="true" className="mb-2.5 w-px self-stretch bg-border" />}
      {others.map((other) => (
        <Link key={other.path} to={other.path} className={`${subTabClass(false)} !text-text-muted hover:!text-text-primary`}>{labelOf('menu.tab', other.label, t)}</Link>
      ))}
      <Link to="/settings/tiers" className="ml-auto shrink-0 whitespace-nowrap pb-2.5 text-sm leading-[18px] text-accent no-underline hover:underline">
        {t('tiers.edit')}
      </Link>
    </div>,
    slot,
  );
}
