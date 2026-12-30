// The root of layout.test.ts and the rows a collect gives for it. To record: print JSON.stringify(layoutRows()).
import fs from 'node:fs';
import path from 'node:path';
import { collectAllDocuments } from '@/indexer/collect-all.ts';
import type { IndexerConfig } from '@/types.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const AREAS = ['memory/resonance', 'memory/learnings', 'memory/retrospectives/2026-12/01', 'memory/distillations', 'learn/acme/widget', 'inbox', 'outbox'];
const VAULTS = ['ψ', 'github.com/acme/one/ψ', 'github.com/Zed/Two/ψ', 'gitlab.com/acme/three/ψ', 'github.com/acme/store/github.com/acme/kept/ψ'];

export function layoutRows(): string[] {
  const root = tempDir('layout-');
  const put = (rel: string) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `## Note\nWords that only the file ${rel} holds, long enough to be stored as a section.\n`);
  };
  const link = (from: string, to: string) => { fs.mkdirSync(path.dirname(path.join(root, from)), { recursive: true }); fs.symlinkSync(path.join(root, to), path.join(root, from)); };
  for (const vault of VAULTS) for (const area of AREAS) put(`${vault}/${area}/note.md`);
  put('ψ/crew/bob/memory/learnings/crew.md');
  put('ψ/crew/bob/CLAUDE.md');
  put('ψ/crew/README.md');
  put('ψ/learn/security-corpus/web/page.txt');
  put('github.com/acme/one/ψ/archive/old.md');
  link('github.com/acme/one/ψ/memory/learnings/old', 'github.com/acme/one/ψ/archive');
  link('github.com/acme/kept/ψ', 'github.com/acme/store/github.com/acme/kept/ψ');
  const config = { repoRoot: root, dbPath: ':memory:', sourcePaths: {
    resonance: 'ψ/memory/resonance', learnings: 'ψ/memory/learnings', retrospectives: 'ψ/memory/retrospectives',
    distillations: 'ψ/memory/distillations', learn: 'ψ/learn', security_corpus: 'ψ/learn/security-corpus' } } as IndexerConfig;
  return collectAllDocuments(config, new Set()).map((d) => `${d.id} | ${d.source_file} | ${d.project ?? ''}`).sort();
}
