/** Top-level `key: value` lines of a note's frontmatter block, values unquoted. null when the note has no closed block. */
export function frontmatterMap(content: string): Map<string, string> | null {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)?.[1];
  if (block === undefined) return null;
  const out = new Map<string, string>();
  for (const line of block.split(/\r?\n/)) {
    const m = /^([A-Za-z_][\w-]*):[ \t]*(.*)$/.exec(line);
    if (!m || !m[2].trim()) continue;
    out.set(m[1], unquote(m[2].trim()));
  }
  return out;
}

function unquote(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try { const parsed: unknown = JSON.parse(value); if (typeof parsed === 'string') return parsed; } catch { /* fall through */ }
    return value.slice(1, -1);
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1);
  return value;
}
