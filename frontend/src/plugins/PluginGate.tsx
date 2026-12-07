import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { usePlugin, type CatalogPlugin } from './catalog';

/**
 * A plugin's page, shown only while its plugin is on (docs/design/everything-is-a-plugin.md: "a plugin that is off
 * takes its tabs and pages with it"). Until the catalog answers, and when it cannot, the page opens as before:
 * only a known "off" closes it.
 */
export function PluginGate({ name, children }: { name: string; children: ReactNode }) {
  const plugin = usePlugin(name);
  if (!plugin || plugin.enabled) return <>{children}</>;
  return (
    <PageShell width="reading">
      <PageHeader title={plugin.name} subtitle={plugin.what} />
      <PluginOff plugin={plugin} />
    </PageShell>
  );
}

/** The notice in place of a page or a view whose plugin is off. */
export function PluginOff({ plugin }: { plugin: CatalogPlugin }) {
  return (
    <EmptyState title={`The ${plugin.name} plugin is off`}>
      <p>{plugin.why ?? 'turned off'}</p>
      <p className="mt-3">
        <Link to={`/plugins/${plugin.name}`} className="text-accent underline-offset-2 hover:underline">
          Turn it on in Settings, Plugins
        </Link>
      </p>
    </EmptyState>
  );
}
