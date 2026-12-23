/**
 * Which writes hand a note to a paired oracle: paired oracles read the notes of a tier that is `shared`. Judged by the resolver that files a note today
 * (resolve.ts), so the answer is where the note lands, whatever named the tier. Who may do it: src/server/note-sharing.ts.
 */
import type { Database } from 'bun:sqlite';
import path from 'node:path';
import { parseFrontmatterDocType, parseFrontmatterString } from '@/indexer/frontmatter.ts';
import { tenantSql } from '@/middleware/tenant.ts';
import { documentTierResolver, sqliteSettingReader } from './for-docs.ts';
import { loadOverrides, loadTiers } from './store.ts';
import type { TierShare } from './types.ts';
import { sharedWith } from './validate.ts';

type From = string | null;
const readers = (sqlite: Database, key: From, on = false): TierShare | undefined =>
  loadTiers(sqliteSettingReader(sqlite)).find((tier) => tier.key === key && (tier.enabled || !on))?.shared;

/** Would a paired oracle read in `to` what it does not read in `from`? `to` counts switched off as well: a note stays there when the tier is switched on. */
export function moreReaders(sqlite: Database, from: From, to: string): boolean {
  const next = readers(sqlite, to), now = readers(sqlite, from, true);
  return next === true ? now !== true : !!next?.some((peer) => !sharedWith(now, peer));
}

/** An existing note put into `to`: every row this space has on the file, and the tiers in `also`. */
export function moveShares(sqlite: Database, sourceFile: string, to: string, also: From[] = []): boolean {
  const { clause, params } = tenantSql('d');
  const rows = sqlite.query(`SELECT DISTINCT d.tier FROM oracle_documents d WHERE d.source_file = ? ${clause}`).all(sourceFile, ...params) as Array<{ tier: From }>;
  return [...rows.map(({ tier }) => tier), ...also].some((from) => moreReaders(sqlite, from, to));
}

/** `text`: the whole file as it is written, or its head; its `tier:` line is read as the indexer reads it. */
export interface Landing { sourceFile: string; type: string; text?: string; root: string }
export function landsIn(sqlite: Database, { sourceFile, type, text = '', root }: Landing): string {
  const tier_hint = parseFrontmatterString(text, ['tier']) ?? undefined;
  return documentTierResolver(sqliteSettingReader(sqlite), loadOverrides(root))({ tier_hint, source_file: sourceFile, type });
}

/**
 * A new note: does the caller name a tier that has a reader, and not the one the note would get anyway? The tier of the note's type and folder is the
 * owner's own choice and stays open, named by hand or not. `usual`: the path the note gets when the caller names none.
 */
export function newNoteShares(sqlite: Database, note: Landing & { usual?: string }): boolean {
  const lands = landsIn(sqlite, note), shared = readers(sqlite, lands);
  return !!shared && (shared === true || shared.length > 0) && lands !== landsIn(sqlite, { ...note, text: '', sourceFile: note.usual ?? note.sourceFile });
}

/** A learning whose path the caller chose; the server's own folder is the usual one. */
export const usualLearning = (sourceFile: string): string => `ψ/memory/learnings/${path.posix.basename(sourceFile)}`;
/** The type a file's text gives a note when it is indexed. */
export const typeOfText = (text: string): string => parseFrontmatterDocType(text, ['type'], 'learning');
