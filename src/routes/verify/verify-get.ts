import { runVerify } from '../../tools/verify.ts';
import { route } from '../route.ts';
import { VerifyQuery, currentRepoRoot, queryToInput } from './model.ts';

export default route('GET /api/verify', (app, path) => app.get(path, async ({ query }) => runVerify(queryToInput(query), currentRepoRoot()), {
  query: VerifyQuery,
  detail: {
    tags: ['search'],
    menu: { group: 'tools', order: 46 },
    summary: 'Verify knowledge base disk files against the DB index',
  },
}));
