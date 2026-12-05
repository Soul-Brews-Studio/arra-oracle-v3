/** POST /api/federation/share: commit a note from a joined node into the hub vault (node token). */
import { t } from 'elysia';
import { sqlite } from '../../db/index.ts';
import { commitNote, noteMarkdown, syncVault } from '../../arra/vault.ts';
import { failed } from '../arra/guard.ts';
import { route } from '../route.ts';
import { hubVault, nodeOr401 } from './model.ts';

export default route('POST /api/federation/share', (app, path) => app.post(path, ({ body, request, set }) => {
  const auth = nodeOr401(request, set);
  if ('error' in auth) return auth.error;
  try {
    const { vault } = hubVault();
    const note = { title: body.title?.trim() || body.text.split('\n')[0].replace(/^#+\s*/, '').slice(0, 80), body: body.text.trim(), concepts: body.concepts ?? [], originId: null };
    const shared = commitNote(vault, note.title, noteMarkdown(note, auth.node.label), auth.node.label);
    syncVault(sqlite, vault);
    return { ok: true, shared };
  } catch (error) { return failed(set, error); }
}, { body: t.Object({ text: t.String({ minLength: 1 }), title: t.Optional(t.String()), concepts: t.Optional(t.Array(t.String())) }), detail: { tags: ['federation'], summary: 'Commit a note from a joined node into the hub vault' } }));
