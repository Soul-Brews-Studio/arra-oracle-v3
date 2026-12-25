import { useState } from 'react';
import { EmptyState, UI, useT } from '@ui-oracle/shared-ui';

/**
 * Something could not be read or drawn: what it was, the reason as it came, and a way to try again. While `onRetry` runs the card stays, so the
 * keyboard keeps its place: the page takes it away when there is something to draw.
 */
export function Failed({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => unknown }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const again = async () => {
    if (busy) return;
    setBusy(true);
    try { await onRetry(); } finally { setBusy(false); }
  };
  return (
    <div role="alert" data-failed>
      <EmptyState title={title}>
        <p className="mb-4 font-mono text-xs break-words">{error instanceof Error ? error.message : String(error)}</p>
        <button type="button" aria-busy={busy} onClick={again} className={UI.btn}>{busy ? t('common.loading') : t('state.loadAgain')}</button>
      </EmptyState>
    </div>
  );
}
