/**
 * Static check of a plugin migration (#3132). A plugin may create, alter and index the tables it owns and nothing else:
 * no DROP TABLE, no DROP COLUMN, no RENAME TO, no statement on a table outside `db.tables`. Never drops is a rule, not a habit.
 */
const ID = String.raw`(?:main\s*\.\s*)?["\`\[]?([A-Za-z_][\w$]*)["\`\]]?`;
const IFNE = String.raw`(?:if\s+not\s+exists\s+)?`;
const re = (source: string) => new RegExp(`^${source}`, 'i');

const CREATE_OBJECT = re(String.raw`create\s+(?:temp(?:orary)?\s+)?(?:virtual\s+)?(?:table|view)\s+${IFNE}${ID}`);
const CREATE_INDEX = re(String.raw`create\s+(?:unique\s+)?index\s+${IFNE}${ID}\s+on\s+${ID}`);
const CREATE_TRIGGER = re(String.raw`create\s+(?:temp(?:orary)?\s+)?trigger\s+${IFNE}${ID}[\s\S]*?\bon\s+${ID}`);
const ALTER = re(String.raw`alter\s+table\s+${ID}\s+(add|drop|rename\s+to|rename)\b`);
const DROP_OBJECT = re(String.raw`drop\s+(table|view|index|trigger)\s+(?:if\s+exists\s+)?${ID}`);
const DML = re(String.raw`(?:insert\s+(?:or\s+\w+\s+)?into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+${ID}`);
const BODY_DML = new RegExp(String.raw`\b(?:insert\s+(?:or\s+\w+\s+)?into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+${ID}`, 'gi');

/** Statements of one migration chunk with comments dropped and string literals blanked; a trigger body (BEGIN ... END) stays whole. */
export function splitStatements(sql: string): string[] {
  const out: string[] = [];
  let cur = '';
  const flush = () => { const text = cur.replace(/\s+/g, ' ').trim(); if (text) out.push(text); cur = ''; };
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === '-' && sql[i + 1] === '-') { while (i < sql.length && sql[i] !== '\n') i++; cur += ' '; continue; }
    if (ch === '/' && sql[i + 1] === '*') { const end = sql.indexOf('*/', i + 2); i = end < 0 ? sql.length : end + 1; cur += ' '; continue; }
    if (ch === "'") { i++; while (i < sql.length && !(sql[i] === "'" && sql[i + 1] !== "'")) i += sql[i] === "'" ? 2 : 1; cur += "''"; continue; }
    if (ch === ';' && !(/^\s*create\s+(?:temp(?:orary)?\s+)?trigger\b/i.test(cur) && !/\bend\s*$/i.test(cur))) { flush(); continue; }
    cur += ch;
  }
  flush();
  return out;
}

/** The first reason `statement` is not allowed, or null. `tableOf` names the table an existing index or trigger sits on. */
export function refuseStatement(statement: string, owned: ReadonlySet<string>, tableOf: (object: string) => string | undefined): string | null {
  const own = (name: string) => owned.has(name.toLowerCase());
  const target = (name: string, verb: string) => own(name) ? null : `${verb} targets "${name}", which this plugin does not own`;
  let m: RegExpMatchArray | null;
  if ((m = statement.match(CREATE_OBJECT))) return target(m[1], 'CREATE');
  if ((m = statement.match(CREATE_INDEX))) return target(m[2], 'CREATE INDEX');
  if ((m = statement.match(CREATE_TRIGGER))) {
    const bad = target(m[2], 'CREATE TRIGGER');
    if (bad) return bad;
    const body = statement.slice(statement.search(/\bbegin\b/i) + 5);
    for (const hit of body.matchAll(BODY_DML)) if (hit[1].toLowerCase() !== 'set' && !own(hit[1])) return `trigger body writes "${hit[1]}", which this plugin does not own`;
    return null;
  }
  if ((m = statement.match(ALTER))) {
    if (/^drop/i.test(m[2])) return 'DROP COLUMN is never allowed';
    if (/^rename\s+to/i.test(m[2])) return 'RENAME TO is never allowed (a table keeps its name)';
    return target(m[1], 'ALTER TABLE');
  }
  if ((m = statement.match(DROP_OBJECT))) {
    const kind = m[1].toLowerCase();
    if (kind === 'table' || kind === 'view') return `DROP ${kind.toUpperCase()} is never allowed (dropping is a human act, docs/RETIRED.md)`;
    const on = tableOf(m[2]);
    return on && !own(on) ? `DROP ${kind.toUpperCase()} "${m[2]}" sits on "${on}", which this plugin does not own` : null;
  }
  if ((m = statement.match(DML))) return target(m[1], 'statement');
  return `unsupported statement "${statement.slice(0, 40)}"`;
}
