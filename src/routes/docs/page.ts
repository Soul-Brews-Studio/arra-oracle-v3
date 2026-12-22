import { docsPage } from '../../openapi/docs-page.ts';
import { route } from '../route.ts';

/** The API docs page. */
export default route('GET /api/docs', (app, path) => app.get(path, () => docsPage(), { detail: { hide: true } }));
