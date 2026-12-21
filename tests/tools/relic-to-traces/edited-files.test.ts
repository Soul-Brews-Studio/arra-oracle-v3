import { expect, test } from 'bun:test';
import { editedFiles } from '@tools/relic-to-traces/map.ts';

test('edited files are repo-relative, a file copied under two roots counts once, outside paths are dropped', () => {
  const { files, outside } = editedFiles({
    '/home/nat/Code/github.com/Soul-Brews-Studio/arra-oracle-v3/src/a.ts': 34,
    '/opt/Code/github.com/Soul-Brews-Studio/arra-oracle-v3/agents/graph-view-3110/src/a.ts': 34,
    '/home/oss/ghq/github.com/soul-brews-studio/arra-oracle-v3/.claude/worktrees/x/src/b.ts': 3,
    '/opt/Code/github.com/Soul-Brews-Studio/arra-oracle-v3-oracle/ψ/memory/x.md': 1,
    '/opt/Code/github.com/laris-co/neo-oracle/ψ/soul-brews-studio/arra-oracle-v3/TODO.md': 5,
    '/private/tmp/claude-501/x/tasks/out.txt': 9,
  });
  expect(files.map((f) => [f.path, f.matchReason])).toEqual([
    ['src/a.ts', 'edited 34x in session'],
    ['src/b.ts', 'edited 3x in session'],
    ['arra-oracle-v3-oracle/ψ/memory/x.md', 'edited 1x in session'],
  ]);
  expect(outside).toBe(2);
});
