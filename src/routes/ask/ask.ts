import { route } from '../route.ts';
import { answerOracleAsk, type AskDeps } from './answer.ts';
import { AskBody } from './model.ts';

export default route('POST /api/ask', (app, path, deps: AskDeps = {}) => app.post(path, async ({ body, set }) => {
  const result = await answerOracleAsk(body, deps);
  if (result.status >= 400) set.status = result.status;
  return result.body;
}, {
  body: AskBody,
  detail: { tags: ['ask'], menu: { group: 'main', path: '/ask', order: 12 }, summary: 'Ask the oracle with cited synthesis over hybrid/vector search' },
}));
