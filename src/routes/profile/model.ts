// Oracle profile schemas and helpers shared by the two profile routes.
import { t } from 'elysia';
import { listOracleProfiles } from '../../oracles/registry.ts';
import type { OracleProfile } from '../../oracles/model.ts';

function oracleCapabilitySchema() {
  return t.Object({
    id: t.String(),
    label: t.String(),
    description: t.String(),
  });
}

export function oracleProfileSchema() {
  return t.Object({
    id: t.String(),
    slug: t.String(),
    name: t.String(),
    role: t.String(),
    theme: t.String(),
    born: t.String(),
    human: t.Optional(t.String()),
    motto: t.String(),
    principles: t.Array(t.String()),
    capabilities: t.Array(oracleCapabilitySchema()),
    workflows: t.Array(t.String()),
    defaultConcepts: t.Array(t.String()),
  });
}

export function profileChoice(profile: OracleProfile) {
  return { id: profile.id, slug: profile.slug, name: profile.name };
}

export function sortedProfiles(): OracleProfile[] {
  return listOracleProfiles().sort((left, right) => left.slug.localeCompare(right.slug));
}

export function profilesResponseSchema() {
  return t.Object({ profiles: t.Array(oracleProfileSchema()), total: t.Number() });
}

export const notFoundSchema = t.Object({
  error: t.String(),
  requested: t.String(),
  profiles: t.Array(t.Object({ id: t.String(), slug: t.String(), name: t.String() })),
});
