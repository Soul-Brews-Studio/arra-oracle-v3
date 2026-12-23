/**
 * Oracle Handoff Handler
 *
 * Write session context to ψ/inbox/handoff/ for future sessions.
 * When vault is configured, writes to vault repo with project-nested paths.
 */

import path from 'path';
import fs from 'fs';
import { detectProject } from '../server/project-detect.ts';
import { slugifyTitle } from '../util/slug.ts';
import { containedHandoffFile } from '../knowledge/handoff.ts';
import { newNoteShares, typeOfText } from '../tiers/sharing.ts';
import { dirInside } from '../util/dir-inside.ts';
import type { ToolContext, ToolResponse, OracleHandoffInput } from './types.ts';

let getVaultPsiRootFn: typeof import('../vault/handler.ts').getVaultPsiRoot | null = null;
async function loadGetVaultPsiRoot(): Promise<typeof import('../vault/handler.ts').getVaultPsiRoot> {
  if (!getVaultPsiRootFn) {
    getVaultPsiRootFn = (await import('../vault/handler.ts')).getVaultPsiRoot;
  }
  return getVaultPsiRootFn;
}

export const handoffToolDef = {
  name: 'oracle_handoff',
  description: 'Write session context to the Oracle inbox for future sessions to pick up. Creates a timestamped markdown file in ψ/inbox/handoff/. Use at end of sessions to preserve context.',
  inputSchema: {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 'The handoff content (markdown). Include context, progress, next steps.'
      },
      slug: {
        type: 'string',
        description: 'Optional slug for the filename. Auto-generated from content if not provided.'
      }
    },
    required: ['content']
  }
};

export async function handleHandoff(ctx: ToolContext, input: OracleHandoffInput): Promise<ToolResponse> {
  // Null-guard: MCP clients sometimes call with no args. Show usage instead of crashing.
  if (input == null || typeof input !== 'object') {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: false,
          error: "arra_handoff requires field 'content' (string). Optional: 'slug' (string).",
          usage: "arra_handoff({ content: 'session summary markdown...', slug: 'optional-slug' })",
          tip: "To list existing handoffs, use arra_inbox() instead."
        }, null, 2)
      }],
      isError: true
    };
  }

  const { content, slug: slugInput } = input as { content?: unknown; slug?: unknown };

  // Validate content: must be a non-empty string before any string ops.
  if (typeof content !== 'string' || content.length === 0) {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: false,
          error: "arra_handoff requires field 'content' (non-empty string).",
          received: content === undefined ? 'undefined' : typeof content,
          usage: "arra_handoff({ content: 'session summary markdown...', slug: 'optional-slug' })",
          tip: "To list existing handoffs, use arra_inbox() instead."
        }, null, 2)
      }],
      isError: true
    };
  }

  // Validate optional slug type if supplied.
  if (slugInput !== undefined && typeof slugInput !== 'string') {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: false,
          error: "arra_handoff field 'slug' must be a string when provided.",
          received: typeof slugInput
        }, null, 2)
      }],
      isError: true
    };
  }

  const now = new Date();

  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const timeStr = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;

  // Derived from the content only when the caller gave no slug — the `||` chain is
  // load-bearing and unchanged. The rule itself now lives in src/util/slug.ts, so a
  // Thai handoff keeps its title instead of falling through to 'handoff'.
  // A caller's slug is sanitised too (as POST /api/handoff does): it names a file, never a path.
  const slug = (slugInput && slugifyTitle(String(slugInput), 80)) || slugifyTitle(content, 50) || 'handoff';

  const filename = `${dateStr}_${timeStr}_${slug}.md`;

  // Resolve vault root for central writes
  const getVaultPsiRoot = await loadGetVaultPsiRoot();
  const vault = getVaultPsiRoot();
  if ('needsInit' in vault) console.error(`[Vault] ${vault.hint}`);
  const vaultRoot = 'path' in vault ? vault.path : null;

  const project = detectProject(ctx.repoRoot)?.toLowerCase() || '_universal';

  let dirPath: string;
  let sourceFileRel: string;
  if (vaultRoot) {
    try {
      dirPath = dirInside(vaultRoot, project, 'ψ', 'inbox', 'handoff'); // the project's folder, only inside the vault
    } catch {
      return { content: [{ type: 'text', text: JSON.stringify({ success: false, error: 'Invalid handoff path' }, null, 2) }], isError: true };
    }
    sourceFileRel = `${project}/ψ/inbox/handoff/${filename}`;
  } else {
    dirPath = path.join(ctx.repoRoot, 'ψ/inbox/handoff');
    sourceFileRel = `ψ/inbox/handoff/${filename}`;
  }

  const shares = newNoteShares(ctx.sqlite, { sourceFile: sourceFileRel, type: typeOfText(content), text: content, root: vaultRoot ?? ctx.repoRoot });
  const refused = shares && (await import('../server/note-sharing.ts')).sharingRefused(shares);
  if (refused) return refused;
  fs.mkdirSync(dirPath, { recursive: true });
  fs.writeFileSync(containedHandoffFile(dirPath, filename), content, 'utf-8');

  console.error(`[MCP:HANDOFF] Written: ${content.length} chars`);

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({
        success: true,
        file: sourceFileRel,
        message: `Handoff written${vaultRoot ? ' (vault)' : ''}. Next session can read it with oracle_inbox().`
      }, null, 2)
    }]
  };
}
