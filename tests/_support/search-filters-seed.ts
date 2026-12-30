/**
 * One small corpus for the search-filter tests (HTTP and MCP): every note says "quokka", so a keyword search finds
 * all of them and only the filters decide what comes back. Two content types are owner-defined (finding, discord-day).
 */
import fs from 'node:fs';
import path from 'node:path';

export interface SeedDoc { id: string; type: string; project: string | null; concepts: string[] }

export const SEED: SeedDoc[] = [
  { id: 'a-learning', type: 'learning', project: 'github.com/laris-co/alpha', concepts: ['ops', 'infra'] },
  { id: 'a-retro', type: 'retro', project: 'github.com/laris-co/alpha', concepts: [] },
  { id: 'b-finding', type: 'finding', project: 'github.com/laris-co/beta', concepts: ['ops'] },
  { id: 'm-learning', type: 'learning', project: 'github.com/Laris-Co/Mixed', concepts: ['Infra'] }, // stored with capitals
  { id: 'o-learning', type: 'learning', project: 'github.com/other-org/gamma', concepts: ['ops', 'infra'] },
  { id: 'o-day', type: 'discord-day', project: 'github.com/other-org/delta', concepts: ['ops', 'chat'] },
  { id: 'u-learning', type: 'learning', project: null, concepts: ['infra'] },
];

export const ids = (docs: Array<{ id: string }>): string[] => docs.map((d) => d.id).sort();

/** The owner's content-types folder: `finding` and `discord-day`, which no built-in knows. */
export function writeOwnerTypes(dataDir: string): void {
  const dir = path.join(dataDir, 'content-types');
  fs.mkdirSync(dir, { recursive: true });
  for (const key of ['finding', 'discord-day']) {
    fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify({ key, label: { en: key, th: key }, extends: 'memory', fields: {} }));
  }
}

type Db = { prepare: (sql: string) => { run: (...args: unknown[]) => unknown } };

export function seedDocuments(sqlite: Db, docs: SeedDoc[] = SEED): void {
  for (const doc of docs) {
    sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, project)
      VALUES (?, ?, ?, ?, 1, 1, 1, ?)`).run(doc.id, doc.type, `ψ/${doc.id}.md`, JSON.stringify(doc.concepts), doc.project);
    sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(doc.id, `quokka ${doc.id}`, doc.concepts.join(' '));
  }
}
