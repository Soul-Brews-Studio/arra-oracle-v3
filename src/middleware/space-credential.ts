/** Is this value the credential of one space: its tenant token or API key (not the `*` entry), a member's token, a paired oracle's? Then it is not the owner's, also where the operator gave the master token the same value. */
import { isLiveMemberToken } from '../connect/store.ts';
import { peerForToken } from '../mcp/peer-tokens.ts';
import { parseTenantApiKeys, parseTenantTokens, safeEqual } from './tenant.ts';

/** What the owner reads who gave the master token such a value. */
export const SHARED_VALUE = 'The value of the master token belongs to a space, a member or a paired oracle too, so it does not count as the master token. Give the master token a value of its own.';

type Env = Record<string, string | undefined>;

function configuredFor(token: string, read: () => Record<string, string>): boolean {
  try { return Object.entries(read()).some(([space, expected]) => space !== '*' && safeEqual(token, expected)); } catch { return false; /* a list nobody can read opens no space */ }
}

export function isOneSpacesCredential(token: string, env: Env = process.env): boolean {
  const { ORACLE_TENANT_TOKENS = process.env.ORACLE_TENANT_TOKENS, ORACLE_TENANT_API_KEYS = process.env.ORACLE_TENANT_API_KEYS } = env;
  if (configuredFor(token, () => parseTenantTokens(ORACLE_TENANT_TOKENS ?? '')) || configuredFor(token, () => parseTenantApiKeys(ORACLE_TENANT_API_KEYS ?? ''))) return true;
  if (peerForToken(token)) return true;
  try { return isLiveMemberToken(token); } catch { return false; /* no database here */ }
}
