import { t } from 'elysia';
import { getOracleProfile } from '../../oracles/registry.ts';
import { withEnvelope } from '../response-envelope.ts';
import { route } from '../route.ts';
import { notFoundSchema, oracleProfileSchema, profileChoice, sortedProfiles } from './model.ts';

export default route('GET /api/oracles/profiles/:slug', (app, path) => app.get(path, ({ params, set }) => {
  const requested = params.slug.trim();
  const profile = getOracleProfile(requested);
  if (!profile) {
    set.status = 404;
    return { error: 'Oracle profile not found', requested: params.slug, profiles: sortedProfiles().map(profileChoice) };
  }
  return profile;
}, {
  params: t.Object({ slug: t.String({ minLength: 1 }) }),
  response: withEnvelope(t.Union([oracleProfileSchema(), notFoundSchema])),
  detail: { tags: ['health'], menu: { group: 'hidden' }, summary: 'Read one code-backed Oracle profile' },
}));
