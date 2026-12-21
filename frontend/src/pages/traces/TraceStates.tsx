import { EmptyState } from '@ui-oracle/shared-ui';
import { Spinner } from '../../components/ui/Spinner';

export function TracesLoading() {
  return (
    <div className="text-center py-20 px-6 text-text-muted flex flex-col items-center gap-3">
      <Spinner size="md" />
      Loading traces...
    </div>
  );
}

export function TracesEmpty() {
  return (
    <EmptyState title="No traces recorded yet.">
      Use <code className="py-1 px-2 rounded text-accent" style={{ background: 'rgba(167, 139, 250, 0.15)' }}>/trace</code> or <code className="py-1 px-2 rounded text-accent" style={{ background: 'rgba(167, 139, 250, 0.15)' }}>oracle_trace()</code> to log discoveries.
    </EmptyState>
  );
}
