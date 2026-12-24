/**
 * POST /api/supersede/document — mark an indexed document as superseded by another (same tenant only).
 */

import { db } from '@/db/index.ts';
import { runSupersede } from '@/tools/supersede.ts';
import type { OracleSupersededInput } from '@/tools/types.ts';
import { SupersedeDocumentBody, tenantDocumentError } from './model.ts';
import { route } from '../route.ts';

export default route('POST /api/supersede/document', (app, path) => app.post(
  path,
  ({ body, set, request }) => {
    try {
      const tenantError = tenantDocumentError(body as OracleSupersededInput);
      if (tenantError) {
        set.status = 404;
        return { success: false, error: tenantError };
      }
      const result = runSupersede(db, body as OracleSupersededInput, request);
      if (result.isError) set.status = 400;
      return result.payload;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      set.status = message.includes('not found') ? 404 : 500;
      return { success: false, error: message };
    }
  },
  {
    body: SupersedeDocumentBody,
    detail: { tags: ['supersede'], summary: 'Mark an indexed document as superseded by another document' },
  },
));
