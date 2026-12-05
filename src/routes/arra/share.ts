/** POST /api/arra/share: one note into an org vault (git commit) or through a joined hub's door (#3110). */
import { route } from '../route.ts';
import { failed } from './guard.ts';
import { ShareBody, shareNote } from './vault-actions.ts';

export default route('POST /api/arra/share', (app, path) => app.post(path, async ({ body, set }) => {
  try { return await shareNote(body); } catch (error) { return failed(set, error); }
}, { body: ShareBody, detail: { tags: ['arra'], summary: 'Write one note into an org vault as .md and commit it' } }));
