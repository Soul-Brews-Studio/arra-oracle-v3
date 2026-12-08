import { describe, expect, test } from 'bun:test';
import { isPsiLearnSource, parsePsiLearnFile } from '@/indexer/learn-doc-source.ts';

describe('ψ/learn source hardening', () => {
  test('namespaces caller-supplied frontmatter ids by source path', () => {
    const content = '---\nid: shared-id\nconcepts: [edge]\n---\n# Shared\n\nBody';
    const left = parsePsiLearnFile('ψ/learn/github.com/acme/left/shared.md', content)[0];
    const right = parsePsiLearnFile('ψ/learn/github.com/acme/right/shared.md', content)[0];

    expect(left.id).toStartWith('learning_psi_learn_');
    expect(right.id).toStartWith('learning_psi_learn_');
    expect(left.id).not.toBe(right.id);
    expect(left.id).toEndWith('_shared-id');
  });

  test('sanitizes unsafe caller-supplied id fragments', () => {
    const doc = parsePsiLearnFile('ψ/learn/a.md', '---\nid: ../bad id/\n---\nBody')[0];

    expect(doc.id).toStartWith('learning_psi_learn_');
    expect(doc.id).not.toContain('/');
    expect(doc.id).not.toContain(' ');
    expect(doc.id).not.toContain('..');
  });

  test('excludes security corpus paths after project-prefix normalization', () => {
    expect(isPsiLearnSource('github.com/acme/repo/ψ/learn/security-corpus/secret.md')).toBe(false);
    expect(isPsiLearnSource('github.com/acme/repo/ψ/learn/notes/public.md')).toBe(true);
  });
});
