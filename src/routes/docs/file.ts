import { docsFile } from '../../openapi/docs-page.ts';
import { route } from '../route.ts';

/** The script and the styles of the API docs page. */
export default route('GET /api/docs/:file', (app, path) => app.get(path, async ({ params, request, set }) => {
  const answer = await docsFile(params.file, request);
  if (answer) return answer;
  set.status = 404;
  return { error: 'Not found' };
}, { detail: { hide: true } }));
