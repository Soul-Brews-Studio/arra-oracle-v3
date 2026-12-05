import { runVerify } from '../../tools/verify.ts';
import { route } from '../route.ts';
import { VerifyBody, bodyToInput, currentRepoRoot } from './model.ts';

export default route('POST /api/verify', (app, path) => app.post(path, async ({ body }) => runVerify(bodyToInput(body), currentRepoRoot()), {
  body: VerifyBody,
  detail: {
    tags: ['search'],
    summary: 'Verify knowledge base and optionally flag orphaned DB entries',
  },
}));
