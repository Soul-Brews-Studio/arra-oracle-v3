import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Write an owner type file into <dir>/content-types/ (dir = the harness data dir). */
export function ownerType(dir: string, key: string, body: unknown, name = `${key}.json`): string {
  mkdirSync(join(dir, 'content-types'), { recursive: true });
  const file = join(dir, 'content-types', name);
  writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body));
  return file;
}

export const DECISION_NOTE = `---
type: decision
title: Use the file as truth
said_by: nat
said_at: 2026-12-01
room: general
posted_by: boy
decided_by: [nat, boy]
status: accepted
replaces: decision_old
---
# Use the file as truth

The database is a projection.
`;
