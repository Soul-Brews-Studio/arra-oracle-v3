/**
 * #3388: the one rule for "does this project belong to this named tenant". It was copied three times (read, files,
 * vault migrate) with segment-anywhere matching, so tenant `github.com` matched every github.com project and a repo
 * name counted as an owner. A project matches when it IS the tenant id, or when its OWNER segment is: the first
 * segment, or the second after a host (`github.com/<owner>/<repo>`). A host-like tenant id (`github.com`) never matches.
 *
 * What counts as a host: a known code host, or a dotted FIRST segment with an owner and a repo after it (3+ segments,
 * self-hosted `git.acme.io/o/r`). The rule reads the segment count, not the id, so `acme.io/repo/sub` belongs to
 * `repo`, not to a space named `acme.io`; a space with a dotted id owns `acme.io/x` and `github.com/acme.io/x` only.
 */
const HOSTS = new Set(['github.com', 'gitlab.com', 'bitbucket.org', 'codeberg.org', 'sr.ht']);
const DOTTED = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;

/** A tenant id that names a code host. A dotted id such as `acme.io` is a legitimate space name and is not refused. */
export function isHostLikeTenant(tenantId: string): boolean {
  return HOSTS.has(tenantId.trim().toLowerCase());
}

/** A first segment is a host when it is a known one, or dotted with an owner and a repo after it (self-hosted). */
const isHostSegment = (seg: string, count: number) => HOSTS.has(seg) || (DOTTED.test(seg) && count >= 3);

/** The owner segment of a project path: `github.com/o/r` and `o/r` give `o`; a bare name has none. */
export function projectOwner(project: string): string | null {
  const segments = project.trim().toLowerCase().split(/[\\/]+/).filter(Boolean);
  if (segments.length < 2) return null;
  return isHostSegment(segments[0], segments.length) ? segments[1] ?? null : segments[0];
}

/**
 * Every `host/owner/repo` a path names: at its start (known or dotted host) or at a known host anywhere in it (an
 * absolute spelling). Dots are resolved and case folded first. For judging the project of a FILE, not of a row.
 */
export function hostProjectsOfPath(filePath: string): string[] {
  const s = filePath.replace(/[\\/]+/g, '/').split('/').reduce<string[]>((out, seg) => {
    if (seg === '..') out.pop(); else if (seg && seg !== '.') out.push(seg.toLowerCase());
    return out;
  }, []);
  return s.flatMap((seg, i) => (i + 2 < s.length && (HOSTS.has(seg) || (i === 0 && DOTTED.test(seg))) ? [s.slice(i, i + 3).join('/')] : []));
}

export function projectMatchesTenant(project: string, tenantId: string): boolean {
  const tenant = tenantId.trim().toLowerCase();
  if (!tenant) return true;
  const trimmed = project.trim();
  if (!trimmed || trimmed.includes('\0') || /^([\\/]|[a-zA-Z]:)/.test(trimmed)) return false;
  if (trimmed.split(/[\\/]+/).includes('..')) return false;
  if (isHostLikeTenant(tenant)) return false;
  return trimmed.toLowerCase() === tenant || projectOwner(trimmed) === tenant;
}
