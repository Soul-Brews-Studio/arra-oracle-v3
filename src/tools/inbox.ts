/**
 * Oracle Inbox Handler
 *
 * List and preview pending handoff files from the Oracle inbox.
 */

import path from 'path';
import fs from 'fs';
import { hiddenFiles, noteFolder } from '../vault/space-files.ts';
import { readTenantId } from '../middleware/tenant.ts';
import { ownFolder, readOwnPage } from '../server/readable-path.ts';
import type { ToolContext, ToolResponse, OracleInboxInput } from './types.ts';

export const inboxToolDef = {
  name: 'oracle_inbox',
  description: 'List and preview pending handoff files from the Oracle inbox. Returns files sorted newest-first with previews.',
  inputSchema: {
    type: 'object',
    properties: {
      limit: {
        type: 'number',
        description: 'Maximum files to return (default: 10)',
        default: 10
      },
      offset: {
        type: 'number',
        description: 'Number of files to skip (for pagination)',
        default: 0
      },
      type: {
        type: 'string',
        enum: ['handoff', 'all'],
        description: 'Filter by inbox type (default: all)',
        default: 'all'
      }
    }
  }
};

export async function handleInbox(ctx: ToolContext, input: OracleInboxInput): Promise<ToolResponse> {
  if (input == null || typeof input !== 'object') throw new Error('inbox input must be an object');
  const { limit = 10, offset = 0, type = 'all' } = input;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('limit must be between 1 and 100');
  }
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new Error('offset must be >= 0');
  }
  if (!['all', 'handoff'].includes(type)) {
    throw new Error('Invalid inbox type: must be one of all, handoff');
  }
  const folder = noteFolder(ctx.repoRoot, 'inbox/handoff', { row: false });
  const results: Array<{ filename: string; path: string; created: string; preview: string; type: string }> = [];

  if (type === 'all' || type === 'handoff') {
    const handoffDir = folder.dir;
    if (fs.existsSync(handoffDir) && ownFolder(path.join(ctx.repoRoot, 'ψ'), handoffDir)) { // a link in it, or on the way to it, is not a page of the folder
      const names = fs.readdirSync(handoffDir).filter(f => f.endsWith('.md'));
      const hidden = hiddenFiles(ctx.sqlite, names.map(f => `${folder.rel}/${f}`), readTenantId(), ctx.repoRoot);
      const files = names
        .filter(f => !hidden.has(`${folder.rel}/${f}`))
        .sort()
        .reverse();

      for (const file of files) {
        const content = readOwnPage(path.join(handoffDir, file));
        if (content === null) continue;
        const dateMatch = file.match(/^(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2})/);
        const created = dateMatch
          ? `${dateMatch[1]}T${dateMatch[2].replace('-', ':')}:00`
          : 'unknown';

        results.push({
          filename: file,
          path: `${folder.rel}/${file}`,
          created,
          preview: content.substring(0, 500),
          type: 'handoff',
        });
      }
    }
  }

  const total = results.length;
  const paginated = results.slice(offset, offset + limit);

  console.error(`[MCP:INBOX] ${total} files, returning ${paginated.length} (offset=${offset})`);

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({ files: paginated, total, limit, offset }, null, 2)
    }]
  };
}
