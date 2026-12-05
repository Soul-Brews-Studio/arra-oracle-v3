import { EmptyState } from '@ui-oracle/shared-ui';
import type { FleetChannel, FleetMessage } from '../fleetLogMock';
import { actor, formatFleetTime, preview, threadEndpoint } from './fleetLogModel';

const channelTone: Record<FleetChannel, string> = {
  maw: 'bg-accent/15 text-accent',
  vault: 'bg-success/15 text-success',
  webhook: 'bg-warning/15 text-warning',
  discord: 'bg-white/10 text-text-secondary',
  'agent-team': 'bg-accent/15 text-accent',
  git: 'bg-success/15 text-success',
};

export function ChannelBadge({ channel }: { channel: FleetChannel | string }) {
  const tone = channelTone[channel as FleetChannel] ?? 'bg-white/10 text-text-secondary';
  return <span className={`inline-flex w-fit shrink-0 items-center rounded-md px-2 py-0.5 font-mono text-[11px] ${tone}`}>{channel}</span>;
}

function Time({ ts }: { ts: number }) {
  return <time className="font-mono text-xs text-text-muted" dateTime={new Date(ts).toISOString()}>{formatFleetTime(ts)}</time>;
}

function TimelineRow({ message, active, onSelect }: { message: FleetMessage; active: boolean; onSelect: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className={`grid w-full min-w-0 cursor-pointer gap-2 rounded-xl border p-4 text-left font-[inherit] transition-colors duration-150 md:grid-cols-[10rem_auto_minmax(0,0.8fr)_minmax(0,1.4fr)] md:items-start ${active ? 'border-accent bg-accent/10' : 'border-border bg-bg-card hover:border-accent/50'}`}
      >
        <Time ts={message.ts} />
        <ChannelBadge channel={message.channel} />
        <span className="min-w-0 break-words text-sm font-medium text-text-primary">{actor(message.fromId)} → {actor(message.toId)}</span>
        <span className="min-w-0 text-sm leading-6 text-text-secondary">{preview(message.text)}</span>
      </button>
    </li>
  );
}

export function FleetTimeline({ messages, activeThread, onSelect, emptyText }: {
  messages: FleetMessage[];
  activeThread: string;
  onSelect: (threadKey: string) => void;
  emptyText: string;
}) {
  if (!messages.length) return <EmptyState title="No fleet messages">{emptyText}</EmptyState>;
  return (
    <ol className="flex min-w-0 flex-col gap-2" aria-label="Fleet log timeline">
      {messages.map((message) => (
        <TimelineRow
          key={message.id}
          message={message}
          active={Boolean(message.threadKey) && message.threadKey === activeThread}
          onSelect={() => { if (message.threadKey) onSelect(message.threadKey); }}
        />
      ))}
    </ol>
  );
}

export function FleetThreadView({ threadKey, messages, loading, error }: {
  threadKey: string;
  messages: FleetMessage[];
  loading: boolean;
  error: string;
}) {
  if (!threadKey) return <EmptyState title="No thread selected">Select a timeline row to inspect its reconciled thread.</EmptyState>;
  return (
    <aside className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-bg-card p-4" aria-labelledby="fleet-thread-title">
      <div className="min-w-0">
        <p className="font-mono text-[11px] uppercase tracking-wide text-accent">Thread view</p>
        <h2 id="fleet-thread-title" className="mt-1 break-all text-base font-semibold text-text-primary">{threadKey}</h2>
        <p className="mt-1 break-all font-mono text-xs text-text-muted">GET {threadEndpoint(threadKey)}</p>
      </div>
      {loading && <p className="text-sm text-text-secondary">Loading thread…</p>}
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!loading && !error && !messages.length && <p className="text-sm text-text-secondary">This thread has no ingested messages.</p>}
      {messages.map((message) => (
        <article key={message.id} className="rounded-lg border border-border bg-bg-secondary p-3">
          <div className="flex flex-wrap items-center gap-2"><ChannelBadge channel={message.channel} /><Time ts={message.ts} /></div>
          <p className="mt-2 text-sm font-medium text-text-primary">{actor(message.fromId)} → {actor(message.toId)}</p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-text-secondary">{message.text ?? 'No text captured.'}</p>
          <p className="mt-2 break-all font-mono text-xs text-text-muted">{message.rawPath ?? 'rawPath: null'}</p>
        </article>
      ))}
    </aside>
  );
}
