/**
 * Share into, and sync from, an org vault (a git repo of markdown). The vault is the truth.
 *
 *   share  write one note as `.md` into `<vault>/ψ/memory/shared/`, commit, push if it tracks a remote
 *   sync   pull every connected vault (fast-forward only) and index it as `hub:<name>`
 *
 * Nothing here forces or rewrites git history; a vault that cannot fast-forward is reported,
 * not repaired.
 */

import type { Database } from 'bun:sqlite';
import fs from 'fs';
import path from 'path';
import { git, gitOrThrow, hasUpstream, headSha } from './git.ts';
import { howToConnect, readConfig, type VaultRef } from './state.ts';
import { indexVaultFiles, readVaultFiles, type IndexReport } from './vault-index.ts';
import { FTS_CONTENT_BY_ID } from '../search/fts-lookup.ts';
import { readJudged, readOwnPage, readablePlace } from '../server/readable-path.ts';
import { activeTenantId, readTenantId } from '../middleware/tenant.ts';
import { mayShare, noteInPrivateSpace } from './share-owner.ts';
import { PRIVATE_SPACE_REFUSAL, isPrivateSpace } from '../middleware/private-spaces.ts';
import { REPO_ROOT } from '../config.ts';
import { privateSpaceOwns } from '../tools/file-owner.ts';
import { refusePrivateFiles } from '../vault/private-block.ts';
import { openRows } from '@/indexer/closed-notes.ts';
import { nameTaken } from '@/util/dir-inside.ts';

export interface ShareInput { id?: string; file?: string; text?: string; title?: string; vault?: string; concepts?: string[] }
export interface ShareResult { vault: string; path: string; rel: string; sha: string | null; pushed: boolean; created: boolean }

export function resolveVault(name?: string): VaultRef {
  const vaults = readConfig()?.vaults ?? [];
  const clean = name?.replace(/^hub:/, '').trim();
  if (clean) {
    const found = vaults.find((v) => v.name === clean);
    if (!found) throw new Error(`no vault named "${clean}" (connected: ${vaults.map((v) => v.name).join(', ') || 'none'}); a vault is given by its name. To connect it: ${howToConnect(clean)}`);
    return found;
  }
  if (vaults.length === 1) return vaults[0];
  throw new Error(vaults.length ? `several vaults connected; pick one with --vault (${vaults.map((v) => v.name).join(', ')})` : `no vault connected. To connect one: ${howToConnect()}`);
}

export function slug(text: string): string {
  return text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'note';
}

/** The note to share: a document id from this arra, a file on disk, or raw text. */
export function noteFrom(sqlite: Database, input: ShareInput): { title: string; body: string; concepts: string[]; originId: string | null } {
  // The vault is shared and pushed: nothing of a private space goes in, not even a title (it names the file and the commit).
  if (isPrivateSpace(activeTenantId())) throw new Error(PRIVATE_SPACE_REFUSAL(activeTenantId()));
  if (input.text?.trim()) {
    const body = input.text.trim();
    return { title: input.title?.trim() || body.split('\n')[0].replace(/^#+\s*/, '').slice(0, 80), body, concepts: input.concepts ?? [], originId: null };
  }
  if (input.file) {
    const abs = path.resolve(input.file);
    if (!fs.existsSync(abs)) throw new Error(`file not found: ${abs}`);
    // a note to share is a psi note: never the data dir's own files, never a state file (same rule as oracle_read)
    const roots = [process.env.ORACLE_REPO_ROOT || REPO_ROOT, process.env.GHQ_ROOT];
    const place = readablePlace(abs, { roots: 'any ψ', requested: abs }); // where it really is: that place is asked whose it is, and that place is read
    if (!place) throw new Error('share: file must be a note inside a psi folder; nothing was read');
    if (privateSpaceOwns(sqlite, abs, place, roots, readTenantId()) || !mayShare(sqlite, abs, readConfig()?.vaults.map((vault) => vault.path) ?? [], place)) throw new Error('share: file is a note of another space; nothing was read');
    const body = readJudged(place).replace(/^---\n[\s\S]*?\n---\n/, '').trim();
    return { title: input.title?.trim() || path.basename(abs, '.md'), body, concepts: input.concepts ?? [], originId: null };
  }
  if (input.id) {
    // Only a note of the caller's own space (#3316): no header = the default tenant, never "any tenant".
    const tenant = readTenantId();
    const doc = sqlite.query(`SELECT id, concepts, origin FROM oracle_documents WHERE id = ?${tenant ? ' AND tenant_id = ?' : ''}${openRows(sqlite, 'oracle_documents')}`)
      .get(input.id, ...(tenant ? [tenant] : [])) as { id: string; concepts: string; origin: string | null } | null;
    if (!doc || noteInPrivateSpace(sqlite, input.id)) throw new Error(`no document with id ${input.id}`);
    if (doc.origin?.startsWith('hub:')) throw new Error(`${input.id} already comes from ${doc.origin}`);
    const fts = sqlite.query(FTS_CONTENT_BY_ID).get(input.id) as { content: string } | null;
    const body = (fts?.content ?? '').trim();
    if (!body) throw new Error(`document ${input.id} has no text to share`);
    let concepts: string[] = [];
    try { concepts = JSON.parse(doc.concepts); } catch { /* not JSON */ }
    return { title: input.title?.trim() || body.split('\n')[0].replace(/^#+\s*/, '').slice(0, 80), body, concepts, originId: doc.id };
  }
  throw new Error('share needs a document id, a file, or text');
}

export function noteMarkdown(note: { title: string; body: string; concepts: string[]; originId: string | null }, by: string, at = new Date()): string {
  const fm = [
    '---',
    `title: ${JSON.stringify(note.title)}`,
    'type: learning',
    `shared_by: ${JSON.stringify(by)}`,
    `shared_at: ${at.toISOString()}`,
    ...(note.originId ? [`origin_id: ${JSON.stringify(note.originId)}`] : []),
    ...(note.concepts.length ? [`concepts: [${note.concepts.map((c) => JSON.stringify(c)).join(', ')}]`] : []),
    '---',
  ];
  return `${fm.join('\n')}\n\n${note.body}\n`;
}

const bodyOf = (md: string) => md.replace(/^---\n[\s\S]*?\n---\n/, '').trim();

/** Write `markdown` into the vault, commit it, push when the branch tracks a remote. */
export function commitNote(vault: VaultRef, title: string, markdown: string, by: string, at = new Date()): ShareResult {
  const dir = path.join(vault.path, 'ψ', 'memory', 'shared');
  fs.mkdirSync(dir, { recursive: true });
  // local date, like the rest of ψ/ (toISOString would name a 01:28 +07 note after yesterday)
  const base = `${at.toLocaleDateString('sv-SE')}_${slug(title)}`;
  let rel = `ψ/memory/shared/${base}.md`;
  for (let n = 2; nameTaken(path.join(vault.path, rel)); n += 1) { // also a link that leads nowhere: a name that is taken is not written through
    // same day, same title, same body (frontmatter times differ) → already shared
    const there = readOwnPage(path.join(vault.path, rel)); // a link under that name is not the vault's page: the note gets the next name
    if (there !== null && bodyOf(there) === bodyOf(markdown)) return { vault: vault.name, path: path.join(vault.path, rel), rel, sha: headSha(vault.path), pushed: false, created: false };
    rel = `ψ/memory/shared/${base}-${n}.md`;
  }
  fs.writeFileSync(path.join(vault.path, rel), markdown);
  gitOrThrow(vault.path, ['add', '--', rel]);
  gitOrThrow(vault.path, ['commit', '-q', '-m', `share: ${title.slice(0, 72)}`, '-m', `shared by ${by} via arra share`, '--only', '--', rel]); // not what somebody else staged
  const pushed = hasUpstream(vault.path) && git(vault.path, ['push', '-q']).ok;
  return { vault: vault.name, path: path.join(vault.path, rel), rel, sha: headSha(vault.path), pushed, created: true };
}

export function shareToVault(sqlite: Database, input: ShareInput): ShareResult {
  const vault = resolveVault(input.vault);
  const by = readConfig()?.name ?? 'arra';
  const note = noteFrom(sqlite, input);
  refusePrivateFiles(sqlite, vault.path); // the same question as a sync: the push takes everything along that waits
  return commitNote(vault, note.title, noteMarkdown(note, by), by);
}

export interface SyncReport extends IndexReport { vault: string; sha: string | null; pulled: 'ff' | 'up-to-date' | 'no-remote' | 'failed'; error?: string }

export function syncVault(sqlite: Database, vault: VaultRef, models?: Record<string, { collection: string }>): SyncReport {
  let pulled: SyncReport['pulled'] = 'no-remote';
  let error: string | undefined;
  if (hasUpstream(vault.path)) {
    const before = headSha(vault.path);
    const r = git(vault.path, ['pull', '-q', '--ff-only'], 120_000);
    pulled = !r.ok ? 'failed' : before === headSha(vault.path) ? 'up-to-date' : 'ff';
    if (!r.ok) error = r.err || r.out;
  }
  const report = indexVaultFiles(sqlite, vault.name, readVaultFiles(vault.path), { models });
  return { vault: `hub:${vault.name}`, sha: headSha(vault.path), pulled, ...(error ? { error } : {}), ...report };
}
