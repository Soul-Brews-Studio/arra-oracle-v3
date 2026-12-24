/**
 * Where a passage of a session transcript may be stored. The transcripts of this machine hold the work of every space, private
 * ones too (src/mcp/session-files-policy.ts), and a capture is a note of the space it is made in. While a space is private a
 * capture therefore goes to a private space the owner names, or nowhere.
 */
import path from 'node:path';
import { REPO_ROOT } from '../config.ts';
import { sqlite } from '../db/index.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { activeTenantId } from '../middleware/tenant.ts';
import { assertPrivateListSet, assertPrivateSpacesKnown } from '../vault/private-setting.ts';

export const CAPTURE_NEEDS_PRIVATE_SPACE = 'This machine has private spaces, and session transcripts hold their work: name the private space that may keep the captures (--space <id>, or ARRA_HUGINN_SPACE=<id>). Nothing was read.';

export const captureAllowed = (space: string = activeTenantId()): boolean => privateSpaces().size === 0 || isPrivateSpace(space);

/** The space a script stores in: what the owner names, else the default space. Throws when that may not hold a capture. */
export function captureSpace(named?: string): string | undefined {
  const space = (named ?? process.env.ARRA_HUGINN_SPACE)?.trim().toLowerCase() || undefined;
  assertPrivateListSet(sqlite); // the list is in the server's environment; a hook runs in a session's
  assertPrivateSpacesKnown(path.join(process.env.ORACLE_REPO_ROOT || REPO_ROOT, 'ψ'));
  if (!captureAllowed(space ?? 'default')) throw new Error(CAPTURE_NEEDS_PRIVATE_SPACE);
  return space;
}
