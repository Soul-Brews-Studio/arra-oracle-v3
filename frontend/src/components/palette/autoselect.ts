// ⌘K: while something is typed and rows match, the first row is chosen, so Enter goes there at once (Nat 2026-12-21: "auto-select
// ที่อันล่าง ... จะได้กด Enter ได้เลย"). Nothing typed, or nothing matches: no row is chosen and Enter searches the notes.
export const autoPick = (query: string, rows: number): number => (query.trim() && rows > 0 ? 0 : -1);
