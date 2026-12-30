// A trace learning file: a project with a line break or tab first or last is not a project name, so it is left out and
// the tags line stays one line.
import { expect, test } from 'bun:test';
import { frontmatter, processLearnings } from './_learning-file-kit.ts';

test.each(['a/b\n', '\na/b', 'a/b\r\n\t', 'a/b\u0085', 'a/b\u2028'])('a project with a control character at an end (case %#) is left out', (project) => {
  const [rel] = processLearnings([`a finding for a project ending ${JSON.stringify(project)}`], project, 'a query');
  expect(frontmatter(rel).map((line) => line.split(':')[0])).toEqual(['title', 'tags', 'created', 'source', 'project', 'trace_query']);
  expect(frontmatter(rel)).toContain('tags: [trace-learning]');
  expect(frontmatter(rel)).toContain('project: unknown');
});
