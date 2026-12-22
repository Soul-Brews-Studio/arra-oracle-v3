/**
 * The count of a GET /api/search answer in words (#3466): "46 notes from 314 matching parts" when more parts of notes match
 * than the pages hold, else "46 results". A plus means "at least". The same words as Studio (frontend/src/pages/search/countLabel.ts).
 */
export function countLabel(data: Record<string, unknown>, shown = 0): string {
  const total = typeof data.total === "number" ? data.total : shown;
  const count = (value: number, capped: unknown) => `${value.toLocaleString("en-US")}${capped ? "+" : ""}`;
  if (typeof data.matched !== "number" || data.matched <= total) return `${count(total, data.totalCapped)} results`;
  return `${count(total, data.totalCapped)} ${total === 1 ? "note" : "notes"} from ${count(data.matched, data.matchedCapped)} matching parts`;
}
