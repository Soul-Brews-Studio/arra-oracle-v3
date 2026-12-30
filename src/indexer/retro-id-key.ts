/**
 * The path part of a retrospective's id: retro_<key>_<section>.
 *
 * Rule (Cluster A, PR1):
 * - The key is the project-first path of the file without ".md": github.com/<Org>/<repo>/ψ/memory/retrospectives/...
 *   It is cut from the ABSOLUTE path at the first host/org/repo/ψ run, so it does not depend on where
 *   ORACLE_REPO_ROOT points (an aggregate vault root and the repo's own root give the same key).
 * - The original case is kept, like resonance and learning ids do. (The project column is lowercased; the id is not.)
 * - A file with no project segment (a root-level ψ/memory/retrospectives/x.md in a checkout that does not sit
 *   under github.com/<Org>/<repo>) keeps its root-relative path. Two such roots can still collide with each
 *   other; the takeover guard in storage.ts refuses that instead of overwriting.
 * - Separators are "/" and the text is NFC, so macOS and Linux spell one file one way.
 */

const PROJECT_FIRST = /(?:^|\/)((?:github\.com|gitlab\.com|bitbucket\.org)\/[^/]+\/[^/]+\/\u03c8\/.+)$/;

export function retroIdKey(relativePath: string, absolutePath?: string): string {
  const slashed = (p: string) => p.split('\\').join('/').normalize('NFC');
  const strip = (p: string) => p.replace(/\.md$/, '');
  if (absolutePath) {
    const anchored = slashed(absolutePath).match(PROJECT_FIRST);
    if (anchored) return strip(anchored[1]);
  }
  const rel = slashed(relativePath);
  const fromRel = rel.match(PROJECT_FIRST);
  return strip(fromRel ? fromRel[1] : rel);
}
