// Live reads for the Fleet Log console: GET /api/fleet-log/search and /api/fleet-log/thread/:key (#2879).
import { API_BASE } from '../../api/oracle';
import { readApiJson } from '../../api/forum';
import type { FleetLogFilters, FleetMessage } from '../fleetLogMock';
import { fleetSearchParams } from './fleetLogModel';

export interface FleetSearchResult {
  messages: FleetMessage[];
  total: number;
}

function asMessages(value: unknown): FleetMessage[] {
  return Array.isArray(value) ? value as FleetMessage[] : [];
}

export async function searchFleetLog(filters: FleetLogFilters, signal?: AbortSignal): Promise<FleetSearchResult> {
  const path = `/fleet-log/search?${fleetSearchParams(filters)}`;
  const response = await fetch(`${API_BASE}${path}`, { headers: { accept: 'application/json' }, signal });
  const data = await readApiJson<{ messages?: unknown; total?: number }>(response, `/api${path}`);
  const messages = asMessages(data.messages);
  return { messages, total: typeof data.total === 'number' ? data.total : messages.length };
}

export async function fetchFleetThread(threadKey: string, signal?: AbortSignal): Promise<FleetMessage[]> {
  const path = `/fleet-log/thread/${encodeURIComponent(threadKey)}`;
  const response = await fetch(`${API_BASE}${path}`, { headers: { accept: 'application/json' }, signal });
  const data = await readApiJson<{ messages?: unknown }>(response, `/api${path}`);
  return asMessages(data.messages);
}
