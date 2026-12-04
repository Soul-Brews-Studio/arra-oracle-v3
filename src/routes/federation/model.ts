import { t } from 'elysia';
import {
  createDefaultFederationProvider,
  FederationCapabilityProvider,
} from '../../federation/capability-provider.ts';

/** What the federation routes take: the provider they read and write (one default, shared by all four). */
export type FederationOptions = { provider?: FederationCapabilityProvider };

let defaultProvider: FederationCapabilityProvider | undefined;

export function federationProvider(options: FederationOptions = {}): FederationCapabilityProvider {
  if (options.provider) return options.provider;
  defaultProvider ??= createDefaultFederationProvider();
  return defaultProvider;
}

export const MeshNodeBody = t.Object({
  id: t.Optional(t.String()),
  name: t.Optional(t.String()),
  url: t.String({ minLength: 1 }),
  capabilities: t.Optional(t.Array(t.String())),
  metadata: t.Optional(t.Record(t.String(), t.Unknown())),
  status: t.Optional(t.Union([t.Literal('active'), t.Literal('disabled')])),
});

export function failure(error: unknown, set: { status?: unknown }) {
  set.status = 400;
  return {
    success: false,
    error: error instanceof Error ? error.message : String(error),
  };
}
