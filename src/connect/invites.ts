/** One-time invite links ("Connect my AI"): for a person the Tailscale headers do not reach. The code is shown once; only its sha256 is kept. */
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db, memberInvites } from '../db/index.ts';
import { newSecret, randomId, sha256, type Scope, type Writer } from './store.ts';

export const INVITE_PREFIX = 'arra_i_';
export const DEFAULT_INVITE_DAYS = 7;
export const MAX_INVITE_DAYS = 90;
const DAY_MS = 86_400_000;

export function createInvite(input: { tenantId: string; scope: Scope; createdBy: string; days?: number }, now = Date.now()): { id: string; code: string; expiresAt: number } {
  const days = Math.min(MAX_INVITE_DAYS, Math.max(1, Math.floor(input.days ?? DEFAULT_INVITE_DAYS)));
  const code = newSecret(INVITE_PREFIX), id = randomId('mi'), expiresAt = now + days * DAY_MS;
  db.insert(memberInvites).values({ id, codeHash: sha256(code), tenantId: input.tenantId, scope: input.scope, createdBy: input.createdBy, createdAt: now, expiresAt }).run();
  return { id, code, expiresAt };
}

/**
 * Spends the invite: one UPDATE that only matches an unused, unexpired row, so two people racing for one code cannot both win.
 * Returns what the invite grants, or null (unknown, used or expired).
 */
export function consumeInvite(code: string, usedBy: string, d: Writer = db, now = Date.now()): { id: string; tenantId: string; scope: Scope } | null {
  if (!code.startsWith(INVITE_PREFIX)) return null;
  const hash = sha256(code);
  const row = d.select().from(memberInvites).where(and(eq(memberInvites.codeHash, hash), isNull(memberInvites.usedAt), gt(memberInvites.expiresAt, now))).get();
  if (!row) return null;
  const won = d.update(memberInvites).set({ usedAt: now, usedBy }).where(and(eq(memberInvites.id, row.id), isNull(memberInvites.usedAt), gt(memberInvites.expiresAt, now))).returning({ id: memberInvites.id }).all();
  return won.length > 0 ? { id: row.id, tenantId: row.tenantId, scope: row.scope === 'write' ? 'write' : 'read' } : null;
}
