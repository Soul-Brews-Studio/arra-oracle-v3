// Pure view-model helpers for the Fleet Log console (ported from the retired FleetLogPage.tsx).
import type { FleetChannel, FleetLogFilters, FleetMessage } from '../fleetLogMock';

export const emptyFleetFilters: FleetLogFilters = { query: '', channels: [], from: '', to: '', since: '', until: '' };

export function formatFleetTime(value: number): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function preview(value: string | null): string {
  const compact = (value ?? '').replace(/\s+/g, ' ').trim();
  return compact.length > 150 ? `${compact.slice(0, 149).trimEnd()}…` : compact || 'No text captured.';
}

export function actor(value: string | null): string {
  return value?.trim() || 'unknown';
}

/** Local-day bounds as epoch ms: a bare YYYY-MM-DD would be read by the server as UTC midnight. */
export function dayStart(date: string): number {
  return new Date(`${date}T00:00:00`).getTime();
}

export function dayEnd(date: string): number {
  return new Date(`${date}T23:59:59.999`).getTime();
}

/** Query params for GET /api/fleet-log/search — the names FLEET_SEARCH_CONTRACT declares. */
export function fleetSearchParams(filters: FleetLogFilters, limit = 200): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set('query', filters.query.trim());
  if (filters.channels.length) params.set('channel', filters.channels.join(','));
  if (filters.from.trim()) params.set('from', filters.from.trim());
  if (filters.to.trim()) params.set('to', filters.to.trim());
  if (filters.since) params.set('since', String(dayStart(filters.since)));
  if (filters.until) params.set('until', String(dayEnd(filters.until)));
  params.set('limit', String(limit));
  return params;
}

export function endpointLabel(filters: FleetLogFilters): string {
  const params = fleetSearchParams(filters);
  params.delete('limit');
  const query = params.toString();
  return `/api/fleet-log/search${query ? `?${query}` : ''}`;
}

export function threadEndpoint(threadKey: string): string {
  return `/api/fleet-log/thread/${encodeURIComponent(threadKey)}`;
}

export function toggleChannel(filters: FleetLogFilters, channel: FleetChannel): FleetLogFilters {
  return {
    ...filters,
    channels: filters.channels.includes(channel)
      ? filters.channels.filter((value) => value !== channel)
      : [...filters.channels, channel],
  };
}

/** Keep the user's thread while it is still visible; otherwise fall back to the newest one. */
export function pickActiveThread(messages: FleetMessage[], selected: string): string {
  if (selected && messages.some((message) => message.threadKey === selected)) return selected;
  return messages.find((message) => message.threadKey)?.threadKey ?? '';
}

export function fleetSummary(messages: FleetMessage[]): { threads: number; channels: number } {
  return {
    threads: new Set(messages.map((message) => message.threadKey).filter(Boolean)).size,
    channels: new Set(messages.map((message) => message.channel)).size,
  };
}
