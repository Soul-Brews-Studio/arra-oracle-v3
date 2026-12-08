import { UI, useT } from '@ui-oracle/shared-ui';
import type { Tier } from '../../api/tiers';
import { SUPERSEDED_COLOR } from './tiersModel';

const dashed = 'flex items-center gap-4 rounded-xl border border-dashed border-border px-3.5 py-3.5';

interface LockedProps {
  locked: Tier[];
  supersededOn: boolean;
  onSuperseded: (enabled: boolean) => void;
  onEnabled: (key: string, enabled: boolean) => void;
}

function Switch({ checked, label, onChange }: { checked: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <>
      <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={checked} aria-label={label} onChange={(event) => onChange(event.currentTarget.checked)} />
      <span aria-hidden="true" className="w-7 shrink-0" />
    </>
  );
}

/**
 * The rows the editor shows but does not edit: the view Superseded and the locked tiers (Archive). Each has a switch that
 * hides or shows its TAB only: their notes stay out of default search either way and open with ?tier=superseded / archive.
 */
export function LockedRows({ locked, supersededOn, onSuperseded, onEnabled }: LockedProps) {
  const t = useT();
  return (
    <ul className="mt-2 grid gap-2">
      <li className={`${dashed} ${supersededOn ? '' : 'opacity-60'}`}>
        <span className="ml-[32px] size-5 shrink-0 rounded-full" style={{ background: SUPERSEDED_COLOR }} />
        <span className="w-[150px] shrink-0 text-sm text-text-primary">{t('tiers.superseded')}</span>
        <span className="min-w-0 flex-1 font-mono text-xs text-text-secondary">{t('tiers.editor.supersededRow')}</span>
        <Switch checked={supersededOn} label={t('tiers.editor.on', { tier: t('tiers.superseded') })} onChange={onSuperseded} />
      </li>
      {locked.map((tier) => (
        <li key={tier.key} className={`${dashed} ${tier.enabled ? '' : 'opacity-60'}`}>
          <span className="ml-[32px] size-5 shrink-0 rounded-full" style={{ background: tier.color }} />
          <span className="w-[150px] shrink-0 text-sm text-text-primary">{tier.label}</span>
          <span className="min-w-0 flex-1 font-mono text-xs text-text-secondary">{t('tiers.editor.lockedRow')}</span>
          <Switch checked={tier.enabled} label={t('tiers.editor.on', { tier: tier.label })} onChange={(on) => onEnabled(tier.key, on)} />
        </li>
      ))}
    </ul>
  );
}
