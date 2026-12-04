import { withEnvelope } from '../response-envelope.ts';
import { route } from '../route.ts';
import { profilesResponseSchema, sortedProfiles } from './model.ts';

export default route('GET /api/oracles/profiles', (app, path) => app.get(path, () => {
  const profiles = sortedProfiles();
  return { profiles, total: profiles.length };
}, {
  response: withEnvelope(profilesResponseSchema()),
  detail: { tags: ['health'], menu: { group: 'hidden' }, summary: 'List code-backed Oracle profiles' },
}));
