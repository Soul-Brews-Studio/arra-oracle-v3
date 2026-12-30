import { useT } from '@ui-oracle/shared-ui';
import { hostLabel } from '../api/host';
import { TopLine } from './TopLine';

/** The server took the connection, and its health is not good: no answer in 5s (`status` null), or an answer that says so. Busy or restarting, not gone. */
export function BusyBanner({ status, onRetry }: { status: number | null; onRetry: () => void }) {
  const t = useT();
  return (
    <TopLine role="status" data-backend-busy={status ?? ''} button={t('gate.checkNow')} onPress={onRetry}>
      {status === null ? t('gate.busy', { host: hostLabel() }) : t('gate.failing', { host: hostLabel(), status })}
    </TopLine>
  );
}
