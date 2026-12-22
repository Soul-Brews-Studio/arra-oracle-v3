/**
 * A project name: what a note's `project` may be when it is stored, and when it names a directory. One place for every
 * writer (oracle_learn, POST /api/learn, PUT /api/learn/:id, the research note, trace distill).
 *
 * A name is plain segments separated by `/` (`owner/repo`, `github.com/owner/repo`, `my-project`), optionally after a
 * `scheme://`. Dots inside a segment are fine (`.github`, `a..b`). Not a name: a segment that is `.` or `..`, an empty
 * segment, a backslash, a control character (see util/plain-text.ts), or more than PROJECT_NAME_MAX characters. A local
 * path may start or end with `/`; that is read off before the name is judged.
 *
 * Two outcomes, by where the value came from:
 *   - the caller named it (`project`): a value that is not a name is an error to the caller;
 *   - it was derived (from `source`, from the working directory, from a stored row): it is dropped, never an error.
 *
 * The rule decides only whether a value is taken. What a writer stores for a value it takes is what it always stored:
 * the HTTP writers the value as sent, lowercased; oracle_learn the `github.com/owner/repo` form.
 */
import { hasControlCharacter } from '../util/plain-text.ts';

export const PROJECT_NAME_MAX = 200;
export const INVALID_PROJECT = `Invalid project: use a plain name such as "owner/repo" or "github.com/owner/repo" (no "." or ".." segments, no empty segments, no backslash or control characters, at most ${PROJECT_NAME_MAX} characters)`;

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** True when `value` is a project name (see the header). The empty string is not one. */
export function isProjectName(value: unknown): value is string {
  if (typeof value !== 'string' || hasControlCharacter(value)) return false; // the value as it arrived, ends included
  const name = value.trim();
  if (!name || name.length > PROJECT_NAME_MAX || name.includes('\\')) return false;
  return name.replace(SCHEME, '').split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

export type ProjectResult<T> = { ok: true; project: T } | { ok: false; error: string };
const INVALID = { ok: false as const, error: INVALID_PROJECT };

/**
 * The one decision, for every writer: may this value be a note's `project`? The value itself (trimmed, without the `/`
 * a local path starts or ends with) must be a project name, and so must the form normalizeProject reads from it. Every
 * documented form passes: `owner/repo`, `github.com/owner/repo`, a URL, a local path, a bare name. null, undefined and a
 * blank value name no project and pass. What is stored is each writer's own business (below).
 */
export function namedProject(input: unknown): ProjectResult<null> {
  if (input === undefined || input === null) return { ok: true, project: null };
  if (typeof input !== 'string' || hasControlCharacter(input)) return INVALID;
  const text = input.trim();
  const plain = text.replace(/^\/+|\/+$/g, '');
  if (plain === '') return { ok: true, project: null };
  if (!isProjectName(plain)) return INVALID;
  const normalized = normalizeProject(text);
  return normalized && !isProjectName(normalized) ? INVALID : { ok: true, project: null };
}

/** A value that was not named by the caller of this write (derived, or read from a stored row): itself, trimmed, when it may be a project; else null (dropped, never an error). */
export function projectNameOrNull(value: string | null | undefined): string | null {
  return typeof value === 'string' && namedProject(value).ok ? value.trim() || null : null;
}

/** The `project` of an HTTP body, as it is stored: the value as sent, trimmed and lowercased; a blank one is null. undefined stays undefined. */
export function storedProject(value: string | null | undefined): ProjectResult<string | null | undefined> {
  if (value === undefined || value === null) return { ok: true, project: value };
  return namedProject(value).ok ? { ok: true, project: value.trim().toLowerCase() || null } : INVALID;
}

/**
 * Normalize project input to "github.com/owner/repo" format.
 * Accepts: github.com/owner/repo, owner/repo, GitHub URLs, local ghq paths.
 */
export function normalizeProject(input?: string): string | null {
  if (!input) return null;

  // Already normalized
  if (input.match(/^github\.com\/[^\/]+\/[^\/]+$/)) {
    return input.toLowerCase();
  }

  // GitHub URL
  const urlMatch = input.match(/https?:\/\/github\.com\/([^\/]+\/[^\/]+)/);
  if (urlMatch) return `github.com/${urlMatch[1].replace(/\.git$/, '')}`.toLowerCase();

  // Local path with github.com
  const pathMatch = input.match(/github\.com\/([^\/]+\/[^\/]+)/);
  if (pathMatch) return `github.com/${pathMatch[1]}`.toLowerCase();

  // Short format: owner/repo
  const shortMatch = input.match(/^([^\/\s]+\/[^\/\s]+)$/);
  if (shortMatch) return `github.com/${shortMatch[1]}`.toLowerCase();

  return null;
}

/**
 * Extract project from source field (fallback).
 * Handles "oracle_learn from github.com/owner/repo" and "rrr: org/repo" formats.
 */
export function extractProjectFromSource(source?: string): string | null {
  if (!source) return null;

  const oracleLearnMatch = source.match(/from\s+(github\.com\/[^\/\s]+\/[^\/\s]+)/);
  if (oracleLearnMatch) return oracleLearnMatch[1].toLowerCase();

  const rrrMatch = source.match(/^rrr:\s*([^\/\s]+\/[^\/\s]+)/);
  if (rrrMatch) return `github.com/${rrrMatch[1]}`.toLowerCase();

  const directMatch = source.match(/(github\.com\/[^\/\s]+\/[^\/\s]+)/);
  if (directMatch) return directMatch[1].toLowerCase();

  return null;
}

/**
 * The `project` argument of oracle_learn, as it is stored: the form normalizeProject reads from the value as sent
 * (`github.com/owner/repo`). A value it reads nothing from (a bare name, a local path with no host in it) names no
 * project here and the project is then derived. A value that may not be a project is an error.
 */
export function explicitProject(input: unknown): ProjectResult<string | null> {
  if (!namedProject(input).ok) return INVALID;
  return { ok: true, project: typeof input === 'string' ? projectNameOrNull(normalizeProject(input)) : null };
}
