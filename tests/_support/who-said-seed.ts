/**
 * Three made-up notes for the who-said-it search tests (#3433), every one saying "numbat": one with all four fields and
 * a moment, one said on a date with no time, one with none of them.
 */
type Db = { prepare: (sql: string) => { run: (...args: any[]) => unknown } };

export const WHO_SAID = [
  { id: 'n-ada', saidBy: 'Ada', postedBy: 'Bo', saidAt: Date.parse('2026-12-20T10:00:00Z'), room: 'garden' },
  { id: 'n-date', saidBy: 'Bo', postedBy: null, saidAt: '2026-12-22', room: 'shed' },
  { id: 'n-bare', saidBy: null, postedBy: null, saidAt: null, room: null },
] as const;

export function seedWhoSaid(sqlite: Db): void {
  for (const n of WHO_SAID) {
    sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, said_by, posted_by, said_at, room)
      VALUES (?, 'learning', ?, '["burrow"]', 1, 1, 1, ?, ?, ?, ?)`).run(n.id, `ψ/${n.id}.md`, n.saidBy, n.postedBy, n.saidAt, n.room);
    sqlite.prepare("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, 'burrow')").run(n.id, `numbat ${n.id}`);
  }
}
