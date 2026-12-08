/** The small checks plugin.json validators share (split out of unified-manifest.ts to keep it under 250 lines). */
import type { UnifiedHttpMethod } from './unified-manifest.ts';

const HTTP_METHODS = new Set<UnifiedHttpMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD', 'ALL']);

export function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }

export function asArray<T>(value: T[] | undefined): T[] { return Array.isArray(value) ? value : []; }

export function assertAbsolutePath(path: string, field: string): void {
  if (typeof path !== 'string' || !path.startsWith('/')) throw new Error(`${field} must be an absolute path`);
}

export function assertMethods(methods: unknown, field: string): void {
  if (methods === undefined) return;
  if (!Array.isArray(methods)) throw new Error(`${field} must be an array`);
  for (const method of methods) {
    if (typeof method !== 'string' || !HTTP_METHODS.has(method.toUpperCase() as UnifiedHttpMethod)) {
      throw new Error(`${field} contains invalid method: ${JSON.stringify(method)}`);
    }
  }
}

export function assertStringArray(value: unknown, field: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`${field} must be an array of strings`);
  }
}

export function assertStringRecord(value: unknown, field: string): void {
  if (value === undefined) return;
  if (!isRecord(value) || Object.values(value).some((item) => typeof item !== 'string')) {
    throw new Error(`${field} must be a string map`);
  }
}

export function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function assertOptionalHandler(value: unknown, field: string): void {
  if (value !== undefined && !isNonBlankString(value)) throw new Error(`${field} must be a string`);
}

export function assertOptionalBoolean(value: unknown, field: string): void { if (value !== undefined && typeof value !== 'boolean') throw new Error(`${field} must be a boolean`); }

