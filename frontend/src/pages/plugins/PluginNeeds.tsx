import { Link } from 'react-router-dom';
import { useT, ZEBRA_ROW } from '@ui-oracle/shared-ui';
import { NeedBadge, StatusBadge } from '../../components/plugins/StatusBadge';
import type { CatalogPlugin } from '../../plugins/catalog';
import { neededByOf, needsOf } from '../../plugins/dependencies';

/**
 * A plugin's dependencies on its own page (#3164). "Needs": each plugin it depends on, the version range written for it,
 * and whether that plugin is present, off or missing. "Needed by": the plugins that depend on this one, on or off; the
 * ones that are on are why a switch-off asks first (plugins/needed.ts). A plugin with neither draws nothing. What a
 * missing or off dependency does to the plugin is the server's call and shows as the plugin's own "off" and why.
 */
const HEADING = 'mb-2 text-sm font-semibold uppercase tracking-wide text-text-secondary';
const CARD = 'divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-bg-card';
const NAME = 'font-mono text-sm font-semibold text-text-primary';

export function PluginNeeds({ plugin, catalog }: { plugin: CatalogPlugin; catalog: Map<string, CatalogPlugin> }) {
  const t = useT();
  const needs = needsOf(plugin, catalog);
  const neededBy = neededByOf(plugin, catalog);
  if (!needs.length && !neededBy.length) return null;
  return (
    <div className="mb-8 space-y-6">
      {needs.length > 0 && (
        <section aria-labelledby="needs-title">
          <h2 id="needs-title" className={HEADING}>{t('plugin.needs.title')}</h2>
          <ul className={CARD}>
            {needs.map((need) => (
              <li key={need.name} data-need={need.name} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 ${ZEBRA_ROW}`}>
                {need.state === 'missing'
                  ? <span className={NAME}>{need.name}</span>
                  : <Link to={`/plugins/${need.name}`} className={`${NAME} hover:text-accent`}>{need.name}</Link>}
                {need.range
                  ? <span className="font-mono text-xs text-text-secondary">{need.range}</span>
                  : <span className="text-xs text-text-muted">{t('plugin.needs.anyVersion')}</span>}
                <span className="grow" />
                {need.state && <NeedBadge state={need.state} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {neededBy.length > 0 && (
        <section aria-labelledby="needed-by-title">
          <h2 id="needed-by-title" className={HEADING}>{t('plugin.neededBy.title')}</h2>
          <ul className={CARD}>
            {neededBy.map((dependent) => (
              <li key={dependent.name} data-needed-by={dependent.name} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 ${ZEBRA_ROW}`}>
                <Link to={`/plugins/${dependent.name}`} className={`${NAME} hover:text-accent`}>{dependent.name}</Link>
                <span className="grow" />
                <StatusBadge tone={dependent.enabled ? 'ok' : 'quiet'}>{dependent.enabled ? t('common.on') : t('common.off')}</StatusBadge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
