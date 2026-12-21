/**
 * What a session was about, from its first turns. Pure, so it is under test.
 * Review of 2026-12-22 (relic-traces-review workflow): most first user turns are chores, broadcasts, loop polls or a
 * pasted house-rules preamble; team-agent sessions hold no user prose at all, only the agent's own lines.
 */

export interface RelicTurn {
  role: string;
  text?: string | null;
}

export type About = { text: string; from: 'user' | 'agent' };

const NOISE = [
  /^\/(model|clear|compact|login|logout|status|config|mcp|exit|resume|cost|context|usage|effort|fast|recap|rrr|where-we-are|loop|calver)\b/i,
  /^you have \d+ unread messages/i,
  /^<<?(system|command|local-command|pasted_content|task-notification|teammate|autonomous-loop)/i,
  /^caveat:/i,
  /^\[request interrupted/i,
  /^the user sent a new message while you were working/i,
  /^\[herdr-sleep\]/i,
  /^\[broadcast from /i,
  /^\[[\w.-]+:[\w.-]+\][^\n]{0,40}broadcast/i,
  /^(poll|heartbeat|digger heartbeat|continue waiting|continue task|check tasklist|check if task|interpreter round)\b/i,
];

const FILLER = /^(now\b|let me\b|i'll\b|i will\b|i have (enough|everything|all)\b|reading\b|good[,.!]|ok(ay)?[,.!]|done[.!]?$|starting\b|checking\b|next\b)/i;

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Enough words to say what was wanted: not `pwd`, `...` or `ok cool!`. */
function substantive(text: string): boolean {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'#/._-]*/gu) ?? [];
  return words.length >= 3 || (words.length >= 1 && /[\u0E00-\u0E7F]/.test(text) && text.length >= 8);
}

/** A worker prompt that opens with `# House rules …` names its job on a `# Task:` line further down. */
export function taskLine(text: string): string | null {
  const m = text.match(/^#+\s*Task:?\s*(.+)$/im);
  return m ? oneLine(m[1]) : null;
}

/** The first thing a person really asked. */
export function firstRealAsk(turns: RelicTurn[]): string | null {
  for (const turn of turns) {
    if (turn.role !== 'user') continue;
    const raw = turn.text ?? '';
    const task = /^\s*#+\s*house rules/i.test(raw) ? taskLine(raw) : null;
    if (task) return task;
    const text = oneLine(raw);
    if (!substantive(text) || /^#+\s*house rules/i.test(text) || NOISE.some((re) => re.test(text))) continue;
    return text;
  }
  return null;
}

/** For a session with no human ask: the agent's first line that names something (an issue, a verdict, a heading). */
export function agentLine(turns: RelicTurn[]): string | null {
  const lines = turns.filter((t) => t.role === 'assistant')
    .flatMap((t) => (t.text ?? '').split('\n'))
    .map((l) => l.replace(/[*`>|]/g, '').replace(/^#+\s+/, '').trim())
    .filter((l) => l.length >= 8 && substantive(l) && !FILLER.test(l));
  return lines.find((l) => /#\d+|verdict|done|complete|merged|fixed|found/i.test(l)) ?? lines[0] ?? null;
}

export function sessionAbout(turns: RelicTurn[]): About | null {
  const ask = firstRealAsk(turns);
  if (ask) return { text: ask, from: 'user' };
  const line = agentLine(turns);
  return line ? { text: `[agent] ${oneLine(line)}`, from: 'agent' } : null;
}
