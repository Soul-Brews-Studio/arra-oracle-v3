import { writeFileSync } from 'fs';
import { join, posix } from 'path';
import { REPO_ROOT } from '../config.ts';
import { slugifySnippet } from '../util/slug.ts';
import { noteFolder, signed } from '../vault/space-files.ts';
import { nameTaken } from '../util/dir-inside.ts';
import { projectNameOrNull } from '../tools/project-name.ts';
import { tenantPathOwner } from '../middleware/private-ground.ts';
import { isPrivateSpace } from '../middleware/private-spaces.ts';
import { activeTenantId } from '../middleware/tenant.ts';
import type { FoundFile } from './types.ts';

function isLearningFilePath(learning: string): boolean {
  return learning.startsWith('ψ/') || learning.includes('/memory/learnings/');
}

function dateStamp(now = new Date()): string {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

/**
 * The same defect as the learn path, under a slightly different rule: here punctuation
 * SEPARATES rather than disappearing, so `[^a-z0-9]+` -> `-` (not `[^a-z0-9\s-]` -> ``).
 * `slugifySnippet` keeps that distinction and only widens the alphabet, so ASCII trace
 * filenames are unchanged while a Thai trace snippet stops slugging to 'learning'.
 */
function traceSnippetSlug(text: string): string {
  return slugifySnippet(text, 50) || 'learning';
}

function yamlSafe(value: string): string {
  return JSON.stringify(value).replace(/^"|"$/g, '');
}

const NAME_TRIES = 500;

/** One file per learning: the first free `<date>_trace-<slug>[-N].md`, never a file that is already there. In the calling space's folder: no row names it. */
function createLearningFile(text: string, traceProject: string | null, traceQuery: string): string {
  const project = projectNameOrNull(traceProject); // a value that may not be a project is left out of the file
  const dateStr = dateStamp();
  const folder = noteFolder(REPO_ROOT, 'memory/learnings', { row: false });
  folder.ensure();
  const slug = `trace-${traceSnippetSlug(text)}`;
  let name = folder.name(dateStr, slug);
  for (let n = 2; n <= NAME_TRIES && nameTaken(join(folder.dir, `${name}.md`)); n += 1) name = folder.name(dateStr, slug, n);
  if (nameTaken(join(folder.dir, `${name}.md`))) name = folder.name(dateStr, `${slug}-${Date.now()}`);
  const relativePath = `${folder.rel}/${name}.md`;
  const fullPath = join(folder.dir, `${name}.md`);
  const title = text.slice(0, 80).trim() || 'Trace learning';

  const content = `---
title: ${yamlSafe(title)}
tags: [trace-learning${project ? `, ${project.split('/').pop()}` : ''}]
created: ${dateStr}
source: Trace discovery
project: ${project || 'unknown'}
trace_query: "${yamlSafe(traceQuery)}"
---

# ${title}

${text}

---
*Auto-generated from trace: "${traceQuery}"*
${project ? `*Source project: ${project}*` : ''}
`;

  writeFileSync(fullPath, signed(content), { encoding: 'utf-8', flag: 'wx' });
  return relativePath;
}

/** Right below ψ/tenants/<space>/. A project of that name is not where it writes, and with a ψ further down the path ends like that of a shared file. */
const inOwnFolder = (file: string, space: string) => tenantPathOwner(file) === space && file.normalize('NFKC').toLowerCase().split('/').filter((part) => part === 'ψ').length === 1;

/**
 * A trace says of the learnings it lists by path that it wrote them. A private space writes into its own folder only, so a path outside
 * of it is a file it found: it goes to the files of the trace, and nobody's file is closed because a private trace named it.
 */
export function sortLearnings(learnings: string[] | undefined): { learnings: string[] | undefined; found: FoundFile[] } {
  const space = activeTenantId();
  if (!Array.isArray(learnings) || !isPrivateSpace(space)) return { learnings, found: [] };
  const named = (item: unknown): item is string => typeof item === 'string' && isLearningFilePath(item.trim()) && !inOwnFolder(posix.normalize(item.trim()), space);
  return { learnings: learnings.filter((item) => !named(item)), found: learnings.filter(named).map((item) => ({ path: item.trim(), type: 'learning', matchReason: 'named as a learning' })) };
}

export function processLearnings(
  learnings: string[] | undefined,
  project: string | null,
  traceQuery: string,
): string[] {
  if (!Array.isArray(learnings) || learnings.length === 0) return [];
  return learnings
    .filter((learning): learning is string => typeof learning === 'string')
    .map((learning) => learning.trim())
    .filter(Boolean)
    .map((learning) => isLearningFilePath(learning)
      ? learning
      : createLearningFile(learning, project, traceQuery));
}
