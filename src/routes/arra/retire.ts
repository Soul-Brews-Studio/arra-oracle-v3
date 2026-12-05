/** POST /api/arra/retire: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. */
import { t } from 'elysia';
import { route } from '../route.ts';
import { run } from './hub-actions.ts';

export default route('POST /api/arra/retire', (app, path) => app.post(path, run('retire'), { body: t.Object({ thing: t.String(), successor: t.String(), why: t.String(), back: t.Optional(t.String()), vault: t.Optional(t.String()) }), detail: { tags: ['arra'], summary: 'Cease by hand: RETIRED.md row in the vault' } }));
