/**
 * The fixture's React page: source of the bundle build.ts makes. It leaves react, react-router-dom and @arra/ui
 * external, so on the Studio it runs on the Studio's own copies. The counter proves hooks work (they throw on a
 * second React), `useLocation` and `AppLink` prove the router and base-path context reach it.
 */
import * as React from 'react';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AppLink, EmptyState, PageHeader, PageShell, useBase } from '@arra/ui';

function FixturePage({ host }: { host: { plugin: string } }) {
  const [count, setCount] = useState(0);
  const { pathname } = useLocation();
  const base = useBase();
  const hostReact = (globalThis as { __arraHost?: { react?: { useState?: unknown } } }).__arraHost?.react;
  return (
    <PageShell width="reading">
      <PageHeader title="Fixture page" subtitle="a prebuilt React bundle, mounted by the Studio" />
      <div className="fx-card" data-testid="fixture-card" data-one-react={String(hostReact?.useState === React.useState)}>
        <p>plugin <b>{host.plugin}</b> at <code>{pathname}</code>, React {React.version}</p>
        <button type="button" className="fx-button" onClick={() => setCount(count + 1)}>clicked {count}</button>
        <p><AppLink to="/fixture-dom">the DOM page</AppLink> (base "{base}")</p>
      </div>
      <EmptyState title="Shared UI">EmptyState comes from @arra/ui, the Studio's own copy.</EmptyState>
    </PageShell>
  );
}

export default { name: 'fixture-page', Page: FixturePage };
