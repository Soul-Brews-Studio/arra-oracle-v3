import { UI, useT } from '@ui-oracle/shared-ui';
import type { FederationPeer } from '../../api/federation';
import { callText, pairingText } from './federationModel';

/** One paired oracle: the tiers it may search (with note counts) and its last calls on /mcp. */
export function PeerCard({ peer }: { peer: FederationPeer }) {
  const t = useT();
  return (
    <section className={UI.card} data-peer={peer.name} aria-label={peer.name}>
      <header className="mb-4 flex flex-wrap items-baseline gap-3">
        <h2 className="font-mono text-lg font-semibold text-text-primary">{peer.name}</h2>
        <span className={UI.badge}>{pairingText(peer, t)}</span>
        <span className="ml-auto text-sm text-text-muted">{t('federation.notes', { n: peer.notes })}</span>
      </header>
      <h3 className="mb-2 text-sm font-medium text-text-primary">{t('federation.tiers')}</h3>
      {peer.tiers.length === 0 ? <p className="mb-4 text-sm text-text-muted">{t('federation.noTiers')}</p> : (
        <ul className="mb-4 grid gap-1.5">
          {peer.tiers.map((tier) => (
            <li key={tier.key} className="flex items-center gap-3 text-sm">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: tier.color }} />
              <span className="min-w-0 flex-1 truncate text-text-primary">{tier.label}</span>
              <span className="text-xs text-text-muted">{tier.to === 'all' ? t('federation.toAll') : t('federation.toPeer')}</span>
              <span className="w-16 text-right font-mono text-text-secondary">{tier.count.toLocaleString()}</span>
            </li>
          ))}
        </ul>
      )}
      <h3 className="mb-2 text-sm font-medium text-text-primary">{t('federation.calls')}</h3>
      {peer.calls.length === 0 ? <p className="text-sm text-text-muted">{t('federation.noCalls')}</p> : (
        <ul className="grid gap-1">
          {peer.calls.map((call, i) => (
            <li key={`${call.at}-${i}`} className="flex gap-3 text-sm">
              <span className="w-36 shrink-0 font-mono text-xs text-text-muted">{new Date(call.at).toLocaleString()}</span>
              <span className="min-w-0 truncate font-mono text-text-secondary">{callText(call)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
