/**
 * detectProject(): the project of a working directory, by the place that directory really has (ghq: `…/<host>/<owner>/<repo>/…`).
 * The folders here are real ones, and so are the links to them.
 */
import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { detectProject } from '@/server/project-detect.ts';

/** A folder of that name, in a new place each time: on a disk that takes `A` for `a`, two tests would share one. */
function folder(name: string): string {
  const at = path.join(tempDir('project-detect-'), name);
  fs.mkdirSync(at, { recursive: true });
  return at;
}

const FOUND: Record<string, [folder: string, project: string]> = {
  'a folder in a GitHub repo': ['Code/github.com/owner/repo/src', 'github.com/owner/repo'],
  'the root of a GitHub repo': ['Code/github.com/owner/repo', 'github.com/owner/repo'],
  'a GitLab repo': ['Code/gitlab.com/owner/repo', 'gitlab.com/owner/repo'],
  'a folder deep in a repo': ['Code/github.com/org/project/packages/core/lib', 'github.com/org/project'],
  'letters in capitals': ['Code/github.com/Owner/Repo/src', 'github.com/owner/repo'],
  'a host in capitals': ['Code/GitHub.COM/MyOrg/MyRepo', 'github.com/myorg/myrepo'],
  'a host nobody knows, below ~/Code': ['Code/git.example.org/owner/repo/src', 'git.example.org/owner/repo'],
};

describe('detectProject finds the project of', () => {
  for (const [what, [name, project]] of Object.entries(FOUND)) it(what, () => {
    expect(detectProject(folder(name))).toBe(project);
  });

  it('a link that leads into a repo', () => {
    const at = folder('Code/github.com/owner/repo/src'), link = path.join(folder('agents'), 'headline');
    fs.symlinkSync(at, link);
    expect(detectProject(link)).toBe('github.com/owner/repo');
  });
});

describe('detectProject answers null for', () => {
  it('a folder in no repo', () => {
    expect(detectProject(folder('random/path'))).toBeNull();
  });

  it('a folder that is not there', () => {
    expect(detectProject(path.join(folder('Code/github.com/owner'), 'gone/src'))).toBeNull();
  });

  it('no directory at all', () => {
    expect([detectProject(undefined), detectProject('')]).toEqual([null, null]);
  });
});
