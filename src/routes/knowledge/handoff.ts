/**
 * POST /api/handoff — write a handoff markdown file under ψ/inbox/handoff.
 */

import path from 'path';
import { REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { tenantDataPath } from '@/middleware/tenant.ts';
import { noteFolder } from '@/vault/space-files.ts';
import { HandoffBody } from './model.ts';
import { relativeKnowledgePath, safeHandoffSlug, writeHandoffFile } from '@/knowledge/handoff.ts';
import { sharingDenied } from '@/server/note-sharing.ts';
import { newNoteShares, typeOfText } from '@/tiers/sharing.ts';
import { route } from '../route.ts';

const repoRoot = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;
const inboxDir = () => tenantDataPath(path.join(repoRoot(), 'ψ/inbox'));
export default route('POST /api/handoff', (app, routePath) => app.post(
  routePath,
  ({ body, set, request }) => {
    try {
      const data = (body ?? {}) as Record<string, any>;
      if (typeof data.content !== 'string' || !data.content.trim()) {
        set.status = 400;
        return { error: 'Missing required field: content' };
      }

      const folder = noteFolder(repoRoot(), 'inbox/handoff', { row: false });
      const dirPath = folder.own ? folder.dir : path.join(inboxDir(), 'handoff');
      const note = { sourceFile: relativeKnowledgePath(repoRoot(), path.join(dirPath, 'handoff.md')), type: typeOfText(data.content), text: data.content, root: repoRoot() };
      const denied = sharingDenied(newNoteShares(sqlite, note), request);
      if (denied) {
        set.status = denied.status;
        return { error: denied.error };
      }
      if (folder.own) folder.ensure();
      const filePath = writeHandoffFile(dirPath, data.content, safeHandoffSlug(data.slug, data.content), new Date(), folder);

      set.status = 201;
      return {
        success: true,
        file: relativeKnowledgePath(repoRoot(), filePath),
        message: 'Handoff written.',
      };
    } catch (error) {
      set.status = 500;
      return { error: error instanceof Error ? error.message : 'Unknown error' };
    }
  },
  {
    body: HandoffBody,
    detail: {
      tags: ['knowledge'],
      menu: { group: 'hidden' },
      summary: 'Write a handoff markdown file',
    },
  },
));
