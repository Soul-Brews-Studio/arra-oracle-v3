/**
 * GET /api/inbox — list handoff files with preview + pagination.
 */

import path from 'path';
import { REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { hiddenFiles } from '@/vault/space-files.ts';
import { readTenantId, tenantDataPath } from '@/middleware/tenant.ts';
import { InboxQuery } from './model.ts';
import { listHandoffFiles, parsePageInt, type InboxFile } from '@/knowledge/inbox.ts';
import { route } from '../route.ts';

const repoRoot = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;
const inboxDir = () => tenantDataPath(path.join(repoRoot(), 'ψ/inbox'));

/** A handoff another space wrote into the shared folder is not listed (src/vault/space-files.ts). */
function shown(files: InboxFile[]): InboxFile[] {
  const hidden = hiddenFiles(sqlite, files.map((file) => file.path), readTenantId(), repoRoot());
  return files.filter((file) => !hidden.has(file.path));
}

export default route('GET /api/inbox', (app, routePath) => app.get(
  routePath,
  ({ query }) => {
    const limit = parsePageInt(query.limit, 10, 1, 100);
    const offset = parsePageInt(query.offset, 0, 0, Number.MAX_SAFE_INTEGER);
    const type = query.type ?? 'all';

    const results = type === 'all' || type === 'handoff'
      ? shown(listHandoffFiles(path.join(inboxDir(), 'handoff'), repoRoot()))
      : [];

    const total = results.length;
    const paginated = results.slice(offset, offset + limit);

    return { files: paginated, total, limit, offset };
  },
  {
    query: InboxQuery,
    detail: {
      tags: ['knowledge'],
      menu: { group: 'hidden' },
      summary: 'List inbox handoff files',
    },
  },
));
