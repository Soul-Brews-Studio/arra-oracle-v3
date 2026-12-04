import { t } from 'elysia';
import { REPO_ROOT } from '../../config.ts';
import type { OracleVerifyInput } from '../../tools/types.ts';

export const VerifyQuery = t.Object({
  check: t.Optional(t.String()),
  type: t.Optional(t.String()),
});

export const VerifyBody = t.Object({
  check: t.Optional(t.Boolean()),
  type: t.Optional(t.String()),
});

function parseBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  if (value === 'false') return false;
  if (value === 'true') return true;
  return undefined;
}

function parseType(value: string | undefined): OracleVerifyInput['type'] {
  return ['principle', 'pattern', 'learning', 'retro', 'all'].includes(value ?? '')
    ? value as OracleVerifyInput['type']
    : 'all';
}

export function queryToInput(query: { check?: string; type?: string }): OracleVerifyInput {
  return {
    check: parseBoolean(query.check),
    type: parseType(query.type),
  };
}

export function bodyToInput(body: { check?: boolean; type?: string }): OracleVerifyInput {
  return {
    check: body.check,
    type: parseType(body.type),
  };
}

export function currentRepoRoot(): string {
  return process.env.ORACLE_REPO_ROOT || REPO_ROOT;
}
