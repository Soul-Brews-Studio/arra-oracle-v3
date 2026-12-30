/**
 * The count of a GET /api/search answer in words (#3466): "36 results · 300 matching parts" when more parts of notes match
 * than the pages hold, else "36 results". The two numbers count different things: meaning search gives rows no part of which
 * matched. A plus means "at least". The same words as Studio (frontend/src/pages/search/countLabel.ts).
 */
export function countLabel(data: Record<string, unknown>, shown = 0): string {
  const total = typeof data.total === "number" ? data.total : shown;
  const words = (value: number, capped: unknown, one: string) =>
    `${value.toLocaleString("en-US")}${capped ? "+" : ""} ${value === 1 && !capped ? one : `${one}s`}`;
  const results = words(total, data.totalCapped, "result");
  if (typeof data.matched !== "number" || data.matched <= total) return results;
  return `${results} · ${words(data.matched, data.matchedCapped, "matching part")}`;
}
