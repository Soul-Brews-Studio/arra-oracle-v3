import { useT } from '@ui-oracle/shared-ui';
import type { AvailablePlugin } from '../../plugins/available';
import { installPlan, needsOf, type Known } from '../../plugins/dependencies';
import { NeedBadge } from './StatusBadge';

/**
 * One plugin of the Available tab: its name, what it provides, the index that listed it, and Install. When the index
 * says it depends on other plugins (#3164) the row lists them, each with the version range written for it and whether
 * it is here already, and says which ones the install brings along: the server installs what is missing first
 * (src/catalog/install-plan.ts). A dependency that is not here and that no index lists is "missing": the server will
 * refuse that install, and the row says so before the click. `listed` is the whole Available list, where those plugins
 * are looked up.
 */
const CHIP = 'rounded border border-border px-1.5 py-0.5 text-[11px] leading-4 whitespace-nowrap text-text-secondary';

export function AvailableRow({ plugin, listed, catalog, busy, admin, onInstall }: {
  plugin: AvailablePlugin;
  listed: AvailablePlugin[];
  catalog: Known;
  busy: boolean;
  /** Install changes the whole store: only an admin sees the button (#3388). */
  admin: boolean;
  onInstall: () => void;
}) {
  const t = useT();
  const needs = needsOf(plugin, catalog);
  const { adds, unlisted } = installPlan(plugin, listed, catalog);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-text-primary">{plugin.name}</span>
          {plugin.provides.map((value) => <span key={value} className={CHIP}>{value}</span>)}
          {plugin.minArra && <span className={CHIP}>arra {plugin.minArra}+</span>}
          {plugin.index && <span className={`${CHIP} border-accent/40`} title={t('plugins.available.indexTitle')}>{plugin.index}</span>}
        </div>
        <p className="mt-0.5 truncate text-xs text-text-secondary">{plugin.description || '-'}</p>
        <p className="mt-0.5 font-mono text-[11px] text-text-muted">{plugin.source}</p>
        {needs.length > 0 && (
          <p data-needs className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
            <span>{t('plugin.needs.title')}</span>
            {needs.map((need) => (
              <span key={need.name} data-need={need.name} className="inline-flex items-center gap-1.5">
                <span className="font-mono text-text-primary">{need.name}</span>
                {need.range && <span className="font-mono">{need.range}</span>}
                {need.state && <NeedBadge state={need.state} toInstall={!unlisted.includes(need.name)} />}
              </span>
            ))}
          </p>
        )}
        {unlisted.length > 0
          ? <p data-unlisted className="mt-1 text-xs text-warning">{t('plugins.available.unlisted', { name: plugin.name, names: unlisted.join(', ') })}</p>
          : adds.length > 0 && <p data-adds className="mt-1 text-xs text-text-secondary">{t('plugins.available.adds', { name: plugin.name, names: adds.join(', ') })}</p>}
      </div>
      {admin && <button
        type="button"
        title={t('plugins.available.trust')}
        disabled={busy}
        onClick={onInstall}
        className="shrink-0 rounded-lg border border-accent/60 bg-accent/15 px-3 py-1 text-xs font-medium text-text-primary hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
      >
        {busy ? t('plugins.available.installing') : t('plugins.available.install')}
      </button>}
    </li>
  );
}
