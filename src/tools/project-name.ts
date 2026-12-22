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

/** A derived value: itself (trimmed) when it is a project name, else null (dropped). */
export function projectNameOrNull(value: string | null | undefined): string | null {
  return isProjectName(value) ? value.trim() : null;
}

export type ProjectResult<T> = { ok: true; project: T } | { ok: false; error: string };
type Named = { ok: true; project: string | null; plain: string | null } | { ok: false; error: string };
const NONE: Named = { ok: true, project: null, plain: null };
const INVALID: Named = { ok: false, error: INVALID_PROJECT };

/**
 * The one reading of a `project` a caller named, for oracle_learn and for the HTTP writers. Normalise first, then judge
 * the result: a form normalizeProject knows (`owner/repo`, `github.com/owner/repo`, a GitHub URL, a local path with the
 * host in it) is `project`, as `github.com/owner/repo`. Any other form is `plain`: trimmed, without the `/` a local
 * path starts or ends with, lowercased. Both must be project names; a control character anywhere is an error.
 */
export function namedProject(input: unknown): Named {
  if (input === undefined || input === null) return NONE;
  if (typeof input !== 'string' || hasControlCharacter(input)) return INVALID;
  const text = input.trim();
  const normalized = normalizeProject(text);
  if (normalized) return isProjectName(normalized) ? { ok: true, project: normalized, plain: null } : INVALID;
  const plain = text.replace(/^\/+|\/+$/g, '');
  if (plain === '') return NONE;
  return isProjectName(plain) ? { ok: true, project: null, plain: plain.toLowerCase() } : INVALID;
}

/** The `project` of an HTTP body, as it is stored: the normalised form, else the plain name. undefined, null and blank stay what they are. */
export function storedProject(value: string | null | undefined): ProjectResult<string | null | undefined> {
  if (value === undefined || value === null || value.trim() === '') return { ok: true, project: value };
  const named = namedProject(value);
  return named.ok ? { ok: true, project: named.project ?? named.plain } : named;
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
 * The `project` argument of oracle_learn: the normalised form of namedProject. A plain form (a bare name, a local path
 * with no host in it) names no project here, as before, and the project is then derived; it is still an error when it
 * is not a project name.
 */
export function explicitProject(input: unknown): ProjectResult<string | null> {
  const named = namedProject(input);
  return named.ok ? { ok: true, project: named.project } : named;
}
