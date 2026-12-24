/**
 * Oracle Supersede Handler
 *
 * Mark old documents as superseded by newer ones.
 * "Nothing is Deleted" — old doc preserved but marked outdated.
 */

import type { Database } from 'bun:sqlite';
import { and, eq } from 'drizzle-orm';
import { oracleDocuments } from '../db/schema.ts';
import { supersedeLog } from '../db/logistics-schema.ts';
import { isPrivateSpace, PRIVATE_IN_LOG } from '../middleware/private-spaces.ts';
import { activeTenantId } from '../middleware/tenant.ts';
import { announceCoreEvent } from '../plugins/sdk/events.ts';
import { noteRef } from '../util/log-text.ts';
import type { ToolContext, ToolResponse, OracleSupersededInput } from './types.ts';
import { openRow } from '@/indexer/closed-notes.ts';
import { markFile, reasonTooLong } from '@/learn/mark-file.ts';

type SupersedeRunResult = {
  payload: Record<string, unknown>;
  isError?: boolean;
};

function cleanRequiredId(value: unknown, field: 'oldId' | 'newId'): SupersedeRunResult | string {
  if (typeof value !== 'string') {
    return {
      payload: {
        success: false,
        error: `arra_supersede requires field '${field}' (non-empty string).`,
        received: value === undefined ? 'undefined' : typeof value,
        usage: "arra_supersede({ oldId: 'learning_X', newId: 'learning_Y' })",
      },
      isError: true,
    };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return {
      payload: {
        success: false,
        error: `arra_supersede requires field '${field}' (non-empty string).`,
        received: 'empty string',
        usage: "arra_supersede({ oldId: 'learning_X', newId: 'learning_Y' })",
      },
      isError: true,
    };
  }
  return trimmed;
}

function cleanOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return value.trim() || null;
}

export const supersedeToolDef = {
  name: 'oracle_supersede',
  description: 'Mark an old learning/document as superseded by a newer one. Aligns with "Nothing is Deleted" - old doc preserved but marked outdated.',
  inputSchema: {
    type: 'object',
    properties: {
      oldId: {
        type: 'string',
        description: 'ID of the document being superseded (the outdated one)'
      },
      newId: {
        type: 'string',
        description: 'ID of the document that supersedes it (the current one)'
      },
      reason: {
        type: 'string',
        description: 'Why the old document is outdated, in a sentence (optional)'
      }
    },
    required: ['oldId', 'newId']
  }
};

/** `request`: who asks, at an HTTP door. */
export function runSupersede(db: ToolContext['db'], input: OracleSupersededInput, request?: Request): SupersedeRunResult {
  if (input == null || typeof input !== 'object') {
    return {
      payload: {
        success: false,
        error: "arra_supersede requires fields 'oldId' and 'newId' (both non-empty strings).",
        usage: "arra_supersede({ oldId: 'learning_X', newId: 'learning_Y', reason?: 'why' })",
        tip: 'Search for the IDs with arra_search or arra_list first.',
      },
      isError: true,
    };
  }

  const args = input as { oldId?: unknown; newId?: unknown; reason?: unknown };
  const oldIdResult = cleanRequiredId(args.oldId, 'oldId');
  if (typeof oldIdResult !== 'string') return oldIdResult;
  const newIdResult = cleanRequiredId(args.newId, 'newId');
  if (typeof newIdResult !== 'string') return newIdResult;
  const oldId = oldIdResult;
  const newId = newIdResult;
  const reason = cleanOptionalString(args.reason), tooLong = reasonTooLong(reason);
  if (tooLong) return { payload: { success: false, error: tooLong }, isError: true };

  if (oldId === newId) {
    return {
      payload: {
        success: false,
        error: 'arra_supersede oldId and newId must be different documents.',
        received: { oldId, newId },
        tip: 'A document cannot supersede itself. Did you intend to update content via arra_learn instead?',
      },
      isError: true,
    };
  }

  const now = Date.now();
  // No tenant named (MCP stdio, an MCP HTTP call with no header, the plugin SDK) = the default tenant (#3313, #3328):
  // every lookup and the UPDATE stay in one tenant, never "the id in any tenant".
  const tenantId = activeTenantId();
  const docWhere = (id: string) => and(eq(oracleDocuments.id, id), eq(oracleDocuments.tenantId, tenantId), openRow(db));
  const successorFor = (id: string) => db.select({ supersededBy: oracleDocuments.supersededBy })
    .from(oracleDocuments)
    .where(docWhere(id))
    .get()?.supersededBy ?? null;
  const oldDoc = db.select({
    id: oracleDocuments.id,
    type: oracleDocuments.type,
    sourceFile: oracleDocuments.sourceFile,
    project: oracleDocuments.project,
    supersededBy: oracleDocuments.supersededBy,
    supersededAt: oracleDocuments.supersededAt,
    supersededReason: oracleDocuments.supersededReason,
  })
    .from(oracleDocuments)
    .where(docWhere(oldId))
    .get();
  const newDoc = db.select({ id: oracleDocuments.id, type: oracleDocuments.type, sourceFile: oracleDocuments.sourceFile })
    .from(oracleDocuments)
    .where(docWhere(newId))
    .get();

  if (!oldDoc) throw new Error(`Old document not found: ${oldId}`);
  if (!newDoc) throw new Error(`New document not found: ${newId}`);
  if (oldDoc.supersededBy) {
    if (oldDoc.supersededBy === newId) {
      return {
        payload: {
          success: true,
          unchanged: true,
          old_id: oldId,
          old_type: oldDoc.type,
          new_id: newId,
          new_type: newDoc.type,
          reason: oldDoc.supersededReason,
          superseded_at: oldDoc.supersededAt ? new Date(oldDoc.supersededAt).toISOString() : null,
          ...markFile((db as unknown as { $client: Database }).$client, oldId, request), // it could not be written then, or the mark is older than the lines
          message: `"${oldId}" is already marked as superseded by "${newId}".`,
        },
      };
    }
    return {
      payload: {
        success: false,
        error: `"${oldId}" is already superseded by "${oldDoc.supersededBy}". Supersede that successor to extend the chain instead of rewriting history.`,
        received: { oldId, newId, existingNewId: oldDoc.supersededBy },
      },
      isError: true,
    };
  }
  for (let cursor: string | null = newId, seen = new Set<string>(); cursor;) {
    if (cursor === oldId) {
      return { payload: { success: false, error: 'arra_supersede would create a supersede cycle.', received: { oldId, newId } }, isError: true };
    }
    if (seen.has(cursor)) break;
    seen.add(cursor);
    cursor = successorFor(cursor);
  }

  db.update(oracleDocuments)
    .set({
      supersededBy: newId,
      supersededAt: now,
      supersededReason: reason,
    })
    .where(docWhere(oldId))
    .run();

  // #7: the audit row. Until now only the HTTP route (routes/supersede/supersede-create.ts) wrote
  // supersede_log, so every supersession performed over MCP was silently unlogged.
  // `supersededBy` here is the ACTOR, not the successor id — the successor lives in
  // oracleDocuments.supersededBy. There is no principal on ToolContext, so 'mcp' names the
  // channel we can actually vouch for rather than inventing a user we cannot.
  // The table has no space column: of a private space's note it keeps that it happened, no path, id or reason.
  db.insert(supersedeLog).values(isPrivateSpace(activeTenantId()) ? { oldPath: PRIVATE_IN_LOG, oldType: oldDoc.type, supersededAt: now, supersededBy: 'mcp' } : {
    oldPath: oldDoc.sourceFile,
    oldId,
    oldType: oldDoc.type,
    newPath: newDoc.sourceFile,
    newId,
    reason,
    supersededAt: now,
    supersededBy: 'mcp',
    project: oldDoc.project,
  }).run();

  const file = markFile((db as unknown as { $client: Database }).$client, oldId, request); // the row counts, marked file or not
  console.error(`[SUPERSEDE] ${noteRef(oldId)} → superseded by → ${noteRef(newId)}`);
  announceCoreEvent('core:document-superseded', { oldId, newId, reason }); // plugins listening through host.events (#3133)

  return {
    payload: {
      success: true,
      old_id: oldId,
      old_type: oldDoc.type,
      new_id: newId,
      new_type: newDoc.type,
      reason,
      superseded_at: new Date(now).toISOString(),
      ...file,
      message: `"${oldId}" is now marked as superseded by "${newId}". It will still appear in search results (P-001 Nothing is Deleted), now flagged with "superseded_by", "superseded_at", and "superseded_reason" fields so callers can follow the replacement pointer.`,
    },
  };
}

export async function handleSupersede(ctx: ToolContext, input: OracleSupersededInput): Promise<ToolResponse> {
  const result = runSupersede(ctx.db, input);
  return {
    content: [{
      type: 'text',
      text: JSON.stringify(result.payload, null, 2),
    }],
    ...(result.isError ? { isError: true } : {}),
  };
}
