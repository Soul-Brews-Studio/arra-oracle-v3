// arra-cli learn <the note, with or without quotes> [--concepts a,b] [--source s]
// Calls: POST /api/learn { pattern, concepts?, source? }
// Note: issue #770 listed this as POST /api/muninn_learn — using actual POST /api/learn route

import type { InvokeContext, InvokeResult } from "../../plugin/types.ts";
import { apiFetch } from "../../lib/api.ts";

const USAGE = 'Usage: arra-cli learn "<pattern>" [--concepts a,b] [--source s]';

export default async function handler(ctx: InvokeContext): Promise<InvokeResult> {
  const args = ctx.args;

  const words: string[] = [];
  let concepts: string[] | undefined;
  let source: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const value = args[i + 1]?.startsWith("--") ? undefined : args[i + 1];
    if (args[i] === "--concepts" && value) {
      concepts = args[++i].split(",").map(c => c.trim()).filter(Boolean);
    } else if (args[i] === "--source" && value) {
      source = args[++i];
    } else if (args[i].startsWith("--")) {
      return { ok: false, error: `learn has no option ${args[i]}, or its value is missing\n${USAGE}` }; // never store half a sentence
    } else {
      words.push(args[i]);
    }
  }

  const pattern = words.join(" ");
  if (!pattern.trim()) return { ok: false, error: USAGE };

  const body: Record<string, unknown> = { pattern };
  if (concepts?.length) body.concepts = concepts;
  if (source) body.source = source;

  const res = await apiFetch("/api/learn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => `HTTP ${res.status}`);
    return { ok: false, error: `Learn failed: ${text}` };
  }

  const data = await res.json() as any;
  const id = data.id ?? data.docId ?? "unknown";
  const byWords = data.embedding === "failed" ? "\n  (found by its words only until the next index run: its vector could not be written)" : "";
  return { ok: true, output: `Learned: ${id}\n  "${pattern}"${byWords}` };
}
