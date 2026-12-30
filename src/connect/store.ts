/**
 * Member tokens ("Connect my AI"): one token per person per company space, kept as a sha256, shown once.
 * A second mint for the same login and tenant revokes the first. A live token is what /mcp accepts (src/mcp/http-auth.ts).
 */
import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db, memberTokens } from '../db/index.ts';

export const MEMBER_TOKEN_PREFIX = 'arra_m_';
export type Scope = 'read' | 'write';
export const isScope = (value: unknown): value is Scope => value === 'read' || value === 'write';
export type Writer = Pick<typeof db, 'select' | 'insert' | 'update'>;
/** last_used_at is written at most once a minute per token. */
export const TOUCH_EVERY_MS = 60_000;

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
export const randomId = (prefix: string): string => `${prefix}_${randomBytes(8).toString('hex')}`;
export const newSecret = (prefix: string): string => `${prefix}${randomBytes(32).toString('base64url')}`;

export interface Member { id: string; login: string; displayName: string; tenantId: string; scope: Scope }
export interface MemberRow extends Omit<Member, 'displayName'> { name: string; created_at: number; last_used_at: number | null; revoked: boolean; created_by: string }
const rowOf = (r: typeof memberTokens.$inferSelect): MemberRow => ({
  id: r.id, login: r.login, name: r.displayName, tenantId: r.tenantId, scope: r.scope === 'write' ? 'write' : 'read',
  created_at: r.createdAt, last_used_at: r.lastUsedAt, revoked: r.revokedAt !== null, created_by: r.createdBy,
});

/** The scope a login already holds in this tenant (a mint again keeps what an admin granted), else 'read'. */
export function heldScope(login: string, tenantId: string, d: Writer = db): Scope {
  const live = d.select().from(memberTokens).where(and(eq(memberTokens.login, login), eq(memberTokens.tenantId, tenantId), isNull(memberTokens.revokedAt))).get();
  return live?.scope === 'write' ? 'write' : 'read';
}

export function mintMemberToken(input: { login: string; displayName: string; tenantId: string; scope: Scope; createdBy: string }, d: Writer = db, now = Date.now()): { id: string; token: string } {
  const token = newSecret(MEMBER_TOKEN_PREFIX), id = randomId('mt');
  d.update(memberTokens).set({ revokedAt: now }).where(and(eq(memberTokens.login, input.login), eq(memberTokens.tenantId, input.tenantId), isNull(memberTokens.revokedAt))).run();
  d.insert(memberTokens).values({ id, tokenHash: sha256(token), login: input.login, displayName: input.displayName, tenantId: input.tenantId, scope: input.scope, createdAt: now, createdBy: input.createdBy }).run();
  return { id, token };
}

function liveRow(token: string) {
  if (!token.startsWith(MEMBER_TOKEN_PREFIX)) return undefined; // no database read for any other bearer
  return db.select().from(memberTokens).where(and(eq(memberTokens.tokenHash, sha256(token)), isNull(memberTokens.revokedAt))).get();
}

/** Whether a bearer is a live member token. Touches nothing (the API-key gate asks this before /mcp does). */
export const isLiveMemberToken = (token: string): boolean => !!liveRow(token);

/** The id and tenant of the live token a bearer is (no touch): proof that the caller holds it, e.g. to revoke their own. */
export function liveMemberOfToken(token: string): { id: string; tenantId: string } | null {
  const row = liveRow(token);
  return row ? { id: row.id, tenantId: row.tenantId } : null;
}

/** The live member a token belongs to, or null (unknown or revoked). Records last use, at most once a minute. */
export function memberForToken(token: string, now = Date.now()): Member | null {
  const row = liveRow(token);
  if (!row) return null;
  if (row.lastUsedAt === null || now - row.lastUsedAt >= TOUCH_EVERY_MS) {
    db.update(memberTokens).set({ lastUsedAt: now }).where(eq(memberTokens.id, row.id)).run();
  }
  return { id: row.id, login: row.login, displayName: row.displayName, tenantId: row.tenantId, scope: row.scope === 'write' ? 'write' : 'read' };
}

/** What /me shows of a person's own tokens (newest first, no secret, no hash). */
export function tokensOfLogin(login: string, tenantId: string): MemberRow[] {
  return db.select().from(memberTokens).where(and(eq(memberTokens.login, login), eq(memberTokens.tenantId, tenantId))).orderBy(desc(memberTokens.createdAt)).limit(20).all().map(rowOf);
}

export function listMembers(tenantId: string): MemberRow[] {
  return db.select().from(memberTokens).where(eq(memberTokens.tenantId, tenantId)).orderBy(desc(memberTokens.createdAt)).limit(500).all().map(rowOf);
}

export function memberById(id: string, tenantId: string): MemberRow | null {
  const row = db.select().from(memberTokens).where(and(eq(memberTokens.id, id), eq(memberTokens.tenantId, tenantId))).get();
  return row ? rowOf(row) : null;
}

export function revokeMember(id: string, tenantId: string, d: Writer = db, now = Date.now()): boolean {
  return d.update(memberTokens).set({ revokedAt: now }).where(and(eq(memberTokens.id, id), eq(memberTokens.tenantId, tenantId), isNull(memberTokens.revokedAt))).returning({ id: memberTokens.id }).all().length > 0;
}

export function setMemberScope(id: string, tenantId: string, scope: Scope): boolean {
  return db.update(memberTokens).set({ scope }).where(and(eq(memberTokens.id, id), eq(memberTokens.tenantId, tenantId), isNull(memberTokens.revokedAt))).returning({ id: memberTokens.id }).all().length > 0;
}
