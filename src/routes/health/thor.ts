import { thorOracleProfile } from '../../oracles/thor.ts';
import { oracleProfileSchema } from '../profile/model.ts';
import { withEnvelope } from '../response-envelope.ts';
import { route } from '../route.ts';

export default route('GET /api/oracles/thor', (app, path) => {
  return app.get(path, () => thorOracleProfile, {
    response: withEnvelope(oracleProfileSchema()),
    detail: {
      tags: ['health'],
      menu: { group: 'hidden' },
      description: 'Returns the Thor Oracle dev/research awakening profile and Stormforge capabilities.',
      summary: 'Thor Oracle dev/research profile',
    },
  });
});
