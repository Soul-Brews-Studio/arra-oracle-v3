import { TIER_CHIP, type Tier } from '../../plugins/catalog';
import { MARK_CHIP, QUERY_CHIP } from './HeaderRow';

/** The key above the rows (Paper "09 /menu"): what the plugin chip, the query chip, the extra paths and the marks mean. */
const TIERS: Tier[] = ['core', 'standard', 'extra'];
const MARK = 'rounded border px-1.5 text-[11px] leading-4';

export function MenuLegend() {
  return (
    <p className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-text-secondary">
      <span className="flex items-center gap-1.5">
        {TIERS.map((tier) => <span key={tier} className={`rounded px-1.5 py-[3px] text-[11px] leading-4 ${TIER_CHIP[tier]}`}>{tier}</span>)}
        the plugin that gives the tab
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`px-1.5 ${QUERY_CHIP}`}>{'{ }'}</span>
        <span className={`px-1.5 ${QUERY_CHIP}`}>{'{1}'}</span>
        ?key=value the link must carry
      </span>
      <span><span className="font-mono text-accent">+ /path</span> also lights the tab</span>
      <span className="flex items-center gap-1.5">
        <span className={`${MARK} ${MARK_CHIP.edited}`}>edited</span>
        <span className={`${MARK} ${MARK_CHIP.hidden}`}>hidden</span>
        your changes
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${MARK} ${MARK_CHIP.new}`}>new</span>
        a plugin added it after you saved
      </span>
    </p>
  );
}
