/**
 * A project name: what a note's `project` may be when it is stored, and when it names a directory. One place for every
 * writer (oracle_learn, POST /api/learn, PUT /api/learn/:id, the research note, trace distill).
 *
 * A name is plain segments separated by `/` (`owner/repo`, `github.com/owner/repo`, `my-project`), optionally after a
 * `scheme://`. Dots inside a segment are fine (`.github`, `a..b`). Not a name: a segment that is `.` or `..`, an empty
 * segment, a backslash, a control character, or more than PROJECT_NAME_MAX characters.
 *
 * Two outcomes, by where the value came from:
 *   - the caller named it (`project`): a value that is not a name is an error to the caller;
 *   - it was derived (from `source`, from the working directory, from a stored row): it is dropped, never an error.
 */
export const PROJECT_NAME_MAX = 200;
export const INVALID_PROJECT = `Invalid project: use a plain name such as "owner/repo" or "github.com/owner/repo" (no "." or ".." segments, no empty segments, no backslash or control characters, at most ${PROJECT_NAME_MAX} characters)`;

const CONTROL = /[\u0000-\u001f\u007f]/;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** True when `value` is a project name (see the header). The empty string is not one. */
export function isProjectName(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const name = value.trim();
  if (!name || name.length > PROJECT_NAME_MAX || name.includes('\\') || CONTROL.test(name)) return false;
  return name.replace(SCHEME, '').split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/** A derived value: itself when it is a project name, else null (dropped). */
export function projectNameOrNull(value: string | null | undefined): string | null {
  return isProjectName(value) ? value : null;
}

export type ProjectResult<T> = { ok: true; project: T } | { ok: false; error: string };

/** The `project` of an HTTP body, as it is stored: lowercased. undefined, null and '' stay what they are. */
export function storedProject(value: string | null | undefined): ProjectResult<string | null | undefined> {
  if (value === undefined || value === null || value.trim() === '') return { ok: true, project: value };
  return isProjectName(value) ? { ok: true, project: value.toLowerCase() } : { ok: false, error: INVALID_PROJECT };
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
 * The `project` argument of oracle_learn. A form normalizeProject knows becomes `github.com/owner/repo` and must be a
 * project name. A form it does not know (a bare name, a local path with no host in it) names no project, as before; it
 * is still an error when it is not a plain path: a local path may start or end with `/`, nothing else is relaxed.
 */
export function explicitProject(input: unknown): ProjectResult<string | null> {
  if (input === undefined || input === null || input === '') return { ok: true, project: null };
  if (typeof input !== 'string') return { ok: false, error: INVALID_PROJECT };
  const normalized = normalizeProject(input);
  if (normalized) return isProjectName(normalized) ? { ok: true, project: normalized } : { ok: false, error: INVALID_PROJECT };
  const bare = input.trim().replace(/^\/+|\/+$/g, '');
  return bare === '' || isProjectName(bare) ? { ok: true, project: null } : { ok: false, error: INVALID_PROJECT };
}
