/** Small shared pieces of the hub UI. */

import type { ReactNode } from 'react';
import { EmptyState, UI } from '@ui-oracle/shared-ui';
import { Badge as StudioBadge, Glass, StatCard, type BadgeTone } from './kit';

/** Hub pages are a Studio route (#3110): cards, stats and badges are Studio's own components. */
export function Card({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <Glass className="min-w-0 p-4 sm:p-6">
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-text">{title}</h2>
          {right}
        </div>
        {children}
      </section>
    </Glass>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return <StatCard label={label} value={value} detail={hint ?? ''} tone="accent" />;
}

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <StudioBadge tone={tone}>{children}</StudioBadge>;
}

export function OwnerOnly({ what }: { what: string }) {
  return (
    <div data-testid="owner-only">
      <EmptyState title="Owner only">
        {what} is served by <code className="font-mono">/api/arra</code>, which answers only on the hub machine itself.
        Open <code className="font-mono">http://127.0.0.1:&lt;port&gt;/hub</code> there. Other machines see the public hub card on Status.
      </EmptyState>
    </div>
  );
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p role="alert" className="mt-3 text-sm text-err-text">{error}</p> : null;
}

export const button = 'focus-ring rounded-xl px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40';
export const primary = UI.btnPrimary;
export const danger = UI.btnDanger;
export const ghost = UI.btn;
export const input = UI.input;
