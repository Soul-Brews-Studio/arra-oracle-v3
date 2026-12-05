import { canvasRegistry, parseCanvasKind } from '../../canvas/registry.ts';

function resolveKind(value: unknown): ReturnType<typeof parseCanvasKind> | 'invalid' {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  return parseCanvasKind(value) ?? 'invalid';
}

export function registryForKind(value: unknown, set: { status?: unknown }) {
  const kind = resolveKind(value);
  if (kind === 'invalid') {
    set.status = 400;
    return { error: 'Invalid canvas plugin kind', kind: value, allowed: ['three', 'react'] };
  }
  return canvasRegistry(kind);
}
