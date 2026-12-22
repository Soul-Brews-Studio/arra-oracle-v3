// handleLearn (the server-side writer behind trace distill and session capture): its project comes from a stored row or
// the working directory, so a value that may not be a project is dropped and the learning is written with no project.
// A value that may be one is stored as this writer always stored it: lowercased.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-server-learn-project-');
const repoRoot = path.join(root, 'repo');
fs.mkdirSync(repoRoot);
fs.mkdirSync(path.join(root, 'home'));
process.env.HOME = path.join(root, 'home');
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
process.env.ORACLE_REPO_ROOT = repoRoot;

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { handleLearn } = await import('@/server/handlers.ts');
const projectOf = (id: string) => (dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(id) as { project: string | null }).project;

test.each(['../..', 'github.com/../..', 'own\\er/repo', 'owner/re\u0000po', 'a//b', `owner/${'r'.repeat(300)}`])('a project that is not a project name (case %#) is dropped', (project) => {
  const around = fs.readdirSync(root).sort();
  const made = handleLearn(`a server learning ${Math.random()}`, 'a source', [], undefined, project);
  expect(made.success).toBe(true);
  expect(projectOf(made.id)).toBeNull();
  expect(fs.readFileSync(path.join(repoRoot, made.file), 'utf-8')).not.toContain('project:');
  expect(fs.readdirSync(root).sort()).toEqual(around);
});

test.each(['github.com/Owner/Repo', 'Owner/Repo', '/Users/n/Code/github.com/O/R', 'https://github.com/O/R/', 'my-project'])('project %p is stored as given, lowercased', (project) => {
  const made = handleLearn(`a server learning for ${project}`, 'a source', [], undefined, project);
  expect(projectOf(made.id)).toBe(project.toLowerCase());
});
