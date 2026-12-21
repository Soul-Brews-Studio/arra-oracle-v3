// Plain words for the Federation page: the pairing state of a peer and when it last called.
import type { FederationPeer } from '../../api/federation';

type T = (key: string, params?: Record<string, string | number>) => string;

/** "paired, no expiry" | "paired until 21 Dec 18:00" | "not paired now". */
export function pairingText(peer: FederationPeer, t: T, locale?: string): string {
  if (!peer.paired) return t('federation.notPaired');
  if (peer.expiresAt === null) return t('federation.pairedForever');
  return t('federation.pairedUntil', { when: new Date(peer.expiresAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) });
}

/** "oracle_search · arra.search/1". */
export const callText = (call: FederationPeer['calls'][number]): string =>
  call.interface.length ? `${call.tool} · ${call.interface.join(', ')}` : call.tool;

/** Peers that are paired now come first, then by name. */
export const sortPeers = (peers: FederationPeer[]): FederationPeer[] =>
  [...peers].sort((a, b) => Number(b.paired) - Number(a.paired) || a.name.localeCompare(b.name));
