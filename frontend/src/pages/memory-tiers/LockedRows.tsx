import { UI, useT } from '@ui-oracle/shared-ui';
import type { Tier } from '../../api/tiers';
import { SUPERSEDED_COLOR } from './tiersModel';

interface LockedProps {
  locked: Tier[];
  supersededOn: boolean;
  onSuperseded: (enabled: boolean) => void;
  onEnabled: (key: string, enabled: boolean) => void;
  counts?: { superseded: number; counts: Record<string, number> } | null;
}

/** Superseded (a view) and Archive (locked): no Edit, only their switch (it shows or hides the tab). */
export function LockedRows({ locked, supersededOn, onSuperseded, onEnabled, counts }: LockedProps) {
  const t = useT();
  const items = [
    { key: 'superseded', label: t('tiers.superseded'), color: SUPERSEDED_COLOR, on: supersededOn, count: counts?.superseded, set: onSuperseded },
    ...locked.map((tier) => ({ key: tier.key, label: tier.label, color: tier.color, on: tier.enabled, count: counts?.counts[tier.key], set: (on: boolean) => onEnabled(tier.key, on) })),
  ];
  return (
    <ul className="mt-3 overflow-hidden rounded-xl border border-border">
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-b-0 odd:bg-bg-card even:bg-bg-secondary">
          <span aria-hidden="true" className="w-4" />
          <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full border border-border" style={{ background: item.color }} />
          <span className="min-w-0 flex-1 text-sm text-text-primary">{item.label}</span>
          <span className="font-mono text-sm text-text-secondary">{item.count ?? 0}</span>
          <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={item.on} aria-label={t('tiers.editor.on', { tier: item.label })} onChange={(e) => item.set(e.currentTarget.checked)} />
        </li>
      ))}
    </ul>
  );
}
