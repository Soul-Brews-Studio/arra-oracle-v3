// Valid-time parsing and vector-hit merging, shared by the memory recall and search routes.
import { currentTenantId } from '../../middleware/tenant.ts';
import { parseValidTime, type MemoryRecord } from './store.ts';
import type { MemoryVectorHit } from './vector.ts';

export function msAsOf(value: string | undefined): number | undefined {
  return value ? parseValidTime(value) : undefined;
}

export function invalidAsOf(set: { status?: number | string }, error: unknown) {
  set.status = 400;
  return { success: false, error: error instanceof Error ? error.message : 'invalid valid-time timestamp' };
}

export function mergeHits(hits: MemoryVectorHit[], records: MemoryRecord[]) {
  const byId = new Map(records.map((record) => [record.id, record]));
  const tenantId = currentTenantId();
  const seen = new Set<string>();
  return hits.flatMap((hit) => {
    if (seen.has(hit.memoryId)) return [];
    const record = byId.get(hit.memoryId);
    if (tenantId && !record) return [];
    const hitTenantId = hitTenant(hit);
    if (tenantId && hitTenantId && hitTenantId !== tenantId) return [];
    const memory = memoryForHit(hit, record);
    seen.add(hit.memoryId);
    return [{ ...memory, score: hit.score, distance: hit.distance, vectorId: hit.vectorId }];
  });
}

function hitTenant(hit: MemoryVectorHit): string | undefined {
  const value = hit.metadata.tenant_id ?? hit.metadata.tenantId ?? hit.metadata.tenant;
  return typeof value === 'string' ? value : undefined;
}

export function entityScoreFromHit(hit: MemoryVectorHit): number | undefined {
  const value = hit.metadata.entityScore
    ?? hit.metadata.entity_score
    ?? hit.metadata.entityMatchScore
    ?? hit.metadata.entity_match_score;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : undefined;
}

function memoryForHit(hit: MemoryVectorHit, record?: MemoryRecord): MemoryRecord {
  if (record) return record;
  const createdAt = metadataText(hit.metadata.createdAt) ?? new Date().toISOString();
  return {
    id: hit.memoryId,
    content: hit.document,
    title: metadataText(hit.metadata.title),
    tags: metadataList(hit.metadata.tags ?? hit.metadata.concepts),
    source: metadataText(hit.metadata.source ?? hit.metadata.source_file),
    createdAt,
    updatedAt: metadataText(hit.metadata.updatedAt) ?? createdAt,
    tier: metadataTier(hit.metadata.tier),
    heatScore: metadataNumber(hit.metadata.heatScore ?? hit.metadata.heat_score) ?? 0,
    usageCount: metadataNumber(hit.metadata.usageCount ?? hit.metadata.usage_count) ?? 0,
    lastAccessedAt: metadataText(hit.metadata.lastAccessedAt ?? hit.metadata.last_accessed_at),
    validFrom: metadataText(hit.metadata.validFrom ?? hit.metadata.valid_from),
    validTo: metadataText(hit.metadata.validTo ?? hit.metadata.valid_to),
  };
}

function metadataText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function metadataTier(value: unknown): MemoryRecord['tier'] {
  return value === 'core' || value === 'cold' ? value : 'warm';
}

function metadataNumber(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function metadataList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return metadataList(parsed);
  } catch {}
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}
