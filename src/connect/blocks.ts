/**
 * Blocks ("Connect my AI"): an admin who revokes ANOTHER person's token also removes that login from the company space, because Tailscale
 * still identifies them and a revoke alone would let them press Connect again. A blocked login gets a 403 on mint, with or without an invite,
 * until an admin unblocks it. A person revoking their own token is never blocked. Nothing is deleted: unblock stamps the row.
 * A block follows its space in any stored case of the id (#3388): the check, the list and the unblock compare lowercased.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, memberBlocks } from '../db/index.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { randomId, type Writer } from './store.ts';

export const BLOCKED_MESSAGE = 'An admin removed your access to this space';

/** The block is this space's, whatever case an earlier build stored its id in. */
const inSpace = (tenantId: string) => sql`lower(${memberBlocks.tenantId}) = ${canonicalSpaceId(tenantId)}`;

export interface BlockRow { login: string; blocked_at: number; blocked_by: string }

export function isBlocked(login: string, tenantId: string, d: Writer = db): boolean {
  return !!d.select({ id: memberBlocks.id }).from(memberBlocks)
    .where(and(inSpace(tenantId), eq(memberBlocks.login, login), isNull(memberBlocks.unblockedAt))).get();
}

/** Blocks a login in a space (again, if it was unblocked before). */
export function blockLogin(login: string, tenantId: string, blockedBy: string, d: Writer = db, now = Date.now()): void {
  d.insert(memberBlocks).values({ id: randomId('mb'), tenantId: canonicalSpaceId(tenantId), login, blockedAt: now, blockedBy })
    .onConflictDoUpdate({ target: [memberBlocks.tenantId, memberBlocks.login], set: { blockedAt: now, blockedBy, unblockedAt: null, unblockedBy: null } })
    .run();
}

/** Lifts a live block; false when the login was not blocked in this space. */
export function unblockLogin(login: string, tenantId: string, unblockedBy: string, d: Writer = db, now = Date.now()): boolean {
  return d.update(memberBlocks).set({ unblockedAt: now, unblockedBy })
    .where(and(inSpace(tenantId), eq(memberBlocks.login, login), isNull(memberBlocks.unblockedAt)))
    .returning({ id: memberBlocks.id }).all().length > 0;
}

/** Every login blocked in a space now (for the admin's members list). */
export function blockedLogins(tenantId: string): BlockRow[] {
  return db.select().from(memberBlocks).where(and(inSpace(tenantId), isNull(memberBlocks.unblockedAt))).all()
    .map((row) => ({ login: row.login, blocked_at: row.blockedAt, blocked_by: row.blockedBy }));
}
