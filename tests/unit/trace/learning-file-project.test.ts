// A trace learning file: the trace's project and query each stay on their own frontmatter line. A project that is not a
// project name is left out; a query is written as one quoted line.
import { expect, test } from 'bun:test';
import { frontmatter, notes, processLearnings, read, root } from './_learning-file-kit.ts';
import fs from 'node:fs';

const KEYS = ['title', 'tags', 'created', 'source', 'project', 'trace_query'];
const keysOf = (rel: string) => frontmatter(rel).map((line) => line.split(':')[0]);

test.each(['a/b\nsourceFile: x/y.md\ntier: pattern', 'a/b\rtier: pattern', '../../up', 'a\\b', 'a//b'])(
  'a project that is not a project name (case %#) is left out of the file', (project) => {
    const top = fs.readdirSync(root).sort();
    const [rel] = processLearnings([`a finding for project case ${JSON.stringify(project)}`], project, 'a query');
    expect(keysOf(rel)).toEqual(KEYS);
    expect(frontmatter(rel)).toContain('project: unknown');
    expect(frontmatter(rel)).toContain('tags: [trace-learning]');
    expect(read(rel)).not.toContain('Source project');
    expect(fs.readdirSync(root).sort()).toEqual(top);
    expect(notes().every((name) => name.endsWith('.md'))).toBe(true);
  });

test('a project name is written as before', () => {
  const [rel] = processLearnings(['a finding for a named project'], 'github.com/owner/repo', 'a query');
  expect(frontmatter(rel)).toContain('project: github.com/owner/repo');
  expect(frontmatter(rel)).toContain('tags: [trace-learning, repo]');
  expect(read(rel)).toContain('*Source project: github.com/owner/repo*');
});

test('a query with a line break stays one frontmatter line', () => {
  const [rel] = processLearnings(['a finding for a long query'], null, 'first line\ntier: pattern\n"quoted"');
  expect(keysOf(rel)).toEqual(KEYS);
  expect(frontmatter(rel)).toContain('trace_query: "first line\\ntier: pattern\\n\\"quoted\\""');
});
