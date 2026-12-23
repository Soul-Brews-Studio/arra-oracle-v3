import { runVerify } from '@/tools/verify.ts';
import { route } from '../route.ts';
import { VerifyQuery, currentRepoRoot, queryToInput } from './model.ts';

export default route('GET /api/verify', (app, path) => app.get(path, async ({ query, set }) => {
  const input = queryToInput(query);
  if (input.check === false) { // a GET only reports
    set.status = 400;
    return { error: 'GET /api/verify only reports. Send POST /api/verify with {"check": false} to mark the rows.' };
  }
  return runVerify(input, currentRepoRoot());
}, {
  query: VerifyQuery,
  detail: {
    tags: ['search'],
    menu: { group: 'tools', order: 46 },
    summary: 'Verify knowledge base disk files against the DB index',
  },
}));
