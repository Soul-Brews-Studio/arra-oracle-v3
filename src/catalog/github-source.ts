/** A plugin source is a GitHub repo and nothing else (split out of install.ts so the index parser can use it without a cycle). */
const PART = /^[A-Za-z0-9_.][A-Za-z0-9_.-]{0,99}$/;

/** "owner/repo", "github.com/owner/repo" or "https://github.com/owner/repo(.git)" -> the clone URL, or null. */
export function githubSource(source: string): string | null {
  const m = source.trim().match(/^(?:https:\/\/)?(?:github\.com\/)?([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/);
  if (!m || !PART.test(m[1]) || !PART.test(m[2]) || m[1].includes('..') || m[2].includes('..')) return null;
  return `https://github.com/${m[1]}/${m[2]}.git`;
}
