/**
 * POST /api/supersede — append to legacy supersede_log table.
 *
 * Kept for backwards compatibility; the MCP write path populates
 * oracle_documents.superseded_by directly, not this table.
 */

import { db, supersedeLog } from '@/db/index.ts';
import { reasonTooLong } from '@/learn/mark-file.ts';
import { isPrivateSpace, PRIVATE_IN_LOG } from '@/middleware/private-spaces.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import { SupersedeBody, cleanString } from './model.ts';
import { route } from '../route.ts';

export default route('POST /api/supersede', (app, path) => app.post(
  path,
  ({ body, set }) => {
    try {
      const data = (body ?? {}) as Record<string, any>;
      const oldPath = cleanString(data.old_path);
      if (!oldPath) {
        set.status = 400;
        return { error: 'Missing required field: old_path' };
      }
      const tooLong = reasonTooLong(data.reason);
      if (tooLong) { set.status = 400; return { error: tooLong }; }

      const result = db.insert(supersedeLog).values(isPrivateSpace(activeTenantId()) ? { oldPath: PRIVATE_IN_LOG, supersededAt: Date.now(), supersededBy: 'user' } : {
        oldPath,
        oldId: cleanString(data.old_id),
        oldTitle: cleanString(data.old_title),
        oldType: cleanString(data.old_type),
        newPath: cleanString(data.new_path),
        newId: cleanString(data.new_id),
        newTitle: cleanString(data.new_title),
        reason: cleanString(data.reason),
        supersededAt: Date.now(),
        supersededBy: cleanString(data.superseded_by) ?? 'user',
        project: cleanString(data.project),
      }).returning({ id: supersedeLog.id }).get();

      set.status = 201;
      return { id: result.id, message: 'Supersession logged' };
    } catch (error) {
      set.status = 500;
      return { error: error instanceof Error ? error.message : 'Unknown error' };
    }
  },
  {
    body: SupersedeBody,
    detail: { tags: ['supersede'], menu: { group: 'hidden' }, summary: 'Append to legacy supersede_log' },
  },
));
