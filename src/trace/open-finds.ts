/**
 * What a trace found, for whoever reads it now. An entry holds a note's id and file, and from a search its title and first words too
 * (from-search.ts). One stored before a space was private, or found through the copy an older index run made of its note, would show that note to
 * everybody who reads the trace. So an entry that names a private space's note, or one that is closed, is left out of the answer. The stored row
 * keeps it until the copies go: then the entry goes for good (forget-private-ids.ts). What a trace found in another open space stays.
 */
import { sqlite } from '../db/index.ts';
import { closedAmong, closedFiles } from '../indexer/closed-notes.ts';
import { filesOfOtherSpaces } from '../indexer/other-space-notes.ts';
import { idsOfOtherPrivateSpaces } from '../indexer/private-docs.ts';
import { privateOwnersOf } from '../middleware/private-ground.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { DEFAULT_TENANT_ID, readTenantId } from '../middleware/tenant.ts';
import { sourceFileCandidates } from './doc-ids.ts';
import type { TraceRecord } from './types.ts';

const FOUND = ['foundFiles', 'foundLearnings', 'foundRetrospectives', 'foundResonance'] as const;
const text = (value: unknown): string[] => (typeof value === 'string' && value.trim() ? [value.trim()] : []);
const fileOf = (entry: unknown) => text(typeof entry === 'string' ? entry : (entry as { path?: unknown } | null)?.path).flatMap(sourceFileCandidates);
const idOf = (entry: unknown) => text((entry as { id?: unknown } | null)?.id);
/** The space a hit came from, when all spaces were searched (from-search.ts). */
const spaceOf = (entry: unknown) => text((entry as { tenant?: unknown } | null)?.tenant).map(canonicalSpaceId);

export function withoutClosedFinds(trace: TraceRecord): TraceRecord {
  const entries = FOUND.flatMap((name) => trace[name] as unknown[]);
  if (privateSpaces().size === 0 || entries.length === 0) return trace;
  const me = canonicalSpaceId(readTenantId() ?? DEFAULT_TENANT_ID), theirs = (space: string) => space !== me && isPrivateSpace(space);
  const files = [...new Set(entries.flatMap(fileOf))], ids = entries.flatMap(idOf), leftOut = new Set([...closedAmong(sqlite, ids), ...idsOfOtherPrivateSpaces(sqlite, ids, me)]);
  const shut = new Set([...closedFiles(sqlite, files, me), ...files.filter((file) => privateOwnersOf(file).some(theirs)),
    ...filesOfOtherSpaces(sqlite, files.map((file) => ({ id: file, source_file: file })), me, { asks: 'reader', onlyPrivate: true })]);
  const open = (entry: unknown) => !spaceOf(entry).some(theirs) && !fileOf(entry).some((file) => shut.has(file)) && !idOf(entry).some((id) => leftOut.has(id));
  return { ...trace, ...Object.fromEntries(FOUND.map((name) => [name, (trace[name] as unknown[]).filter(open)])) };
}
