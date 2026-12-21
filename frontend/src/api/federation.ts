// The Federation page's data (GET /api/v1/federation/peers, src/federation/peer-view.ts): per paired oracle, the
// tiers shared with it and their note counts, and its last calls on /mcp. Never a token.
import { API_BASE } from './oracle';

export interface PeerCall { at: number; tool: string; interface: string[] }
export interface PeerTier { key: string; label: string; color: string; count: number; to: 'all' | 'named' }
export interface FederationPeer { name: string; paired: boolean; expiresAt: number | null; tiers: PeerTier[]; notes: number; calls: PeerCall[] }
export interface FederationView { peers: FederationPeer[]; everyone: PeerTier[] }

export async function getFederation(fetcher: typeof fetch = fetch): Promise<FederationView> {
  const res = await fetcher(`${API_BASE}/v1/federation/peers`);
  if (!res.ok) throw new Error(`/api/v1/federation/peers returned ${res.status}`);
  const body = await res.json() as FederationView | { data: FederationView };
  return 'data' in body ? body.data : body;
}
