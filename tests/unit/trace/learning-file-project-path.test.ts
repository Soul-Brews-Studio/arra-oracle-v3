// A trace learning file: a trace's project that is a local path, a URL or a short name is written to the file as the
// trace holds it.
import { expect, test } from 'bun:test';
import { frontmatter, processLearnings, read } from './_learning-file-kit.ts';

test.each(['/Users/n/Code/github.com/O/R', 'O/R', 'https://github.com/O/R', 'my-project'])('project %p is written as it is', (project) => {
  const [rel] = processLearnings([`a finding for ${project}`], project, 'a query');
  expect(frontmatter(rel)).toContain(`project: ${project}`);
  expect(read(rel)).toContain(`*Source project: ${project}*`);
});
