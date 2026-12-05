import { useEffect, useState, type FormEvent } from 'react';
import { PageHeader, PageShell, askConfirm } from '@ui-oracle/shared-ui';
import { learnClient, type LearnClient, type LearnEntry } from '../../api/learn';
import { LearnEntryList, LearnForm } from './LearnForm';
import {
  emptyLearnForm,
  filterEntries,
  formFromEntry,
  learnPayload,
  learnSummary,
  loadLearnEntries,
  type LearnFormState,
  type LearnPageState,
} from './learnModel';

const searchClass = 'w-full max-w-xs bg-bg-secondary border border-border text-text-primary px-3 py-2 rounded-lg text-sm font-[inherit] outline-none focus:border-accent transition-colors duration-200 placeholder:text-text-muted';

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export function LearnPage({ client = learnClient }: { client?: LearnClient }) {
  const [entries, setEntries] = useState<LearnEntry[]>([]);
  const [form, setForm] = useState<LearnFormState>(emptyLearnForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [state, setState] = useState<LearnPageState>('idle');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  async function reload() {
    setState('loading');
    setError('');
    try {
      setEntries(await loadLearnEntries(client));
      setState('ready');
    } catch (cause) {
      setError(message(cause));
      setState('error');
    }
  }

  useEffect(() => { void reload(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState('saving');
    setError('');
    try {
      if (editingId) await client.updateLearn(editingId, learnPayload(form));
      else await client.createLearn(learnPayload(form));
      setForm(emptyLearnForm);
      setEditingId(null);
      await reload();
    } catch (cause) {
      setError(message(cause));
      setState('error');
    }
  }

  async function remove(entry: LearnEntry) {
    const ok = await askConfirm({
      title: `Soft-delete "${entry.title}"?`,
      body: 'The learning is marked superseded and leaves the active list. Nothing is deleted from the vault.',
      confirm: 'Soft-delete',
      danger: true,
    });
    if (!ok) return;
    setState('saving');
    setError('');
    try {
      await client.deleteLearn(entry.id);
      setEntries((current) => current.filter((item) => item.id !== entry.id));
      if (editingId === entry.id) { setEditingId(null); setForm(emptyLearnForm); }
      setState('ready');
    } catch (cause) {
      setError(message(cause));
      setState('error');
    }
  }

  function edit(entry: LearnEntry) {
    setEditingId(entry.id);
    setForm(formFromEntry(entry));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const busy = state === 'loading' || state === 'saving';
  const visible = filterEntries(entries, query);
  return (
    <PageShell width="reading">
      <PageHeader title="Learn" subtitle="Add, edit and soft-delete Oracle learnings" />
      <LearnForm
        editing={Boolean(editingId)}
        form={form}
        saving={state === 'saving'}
        onChange={setForm}
        onCancel={() => { setEditingId(null); setForm(emptyLearnForm); }}
        onSubmit={(event) => void submit(event)}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-secondary">{learnSummary(state, entries.length)}</p>
        <input className={searchClass} type="search" placeholder="Filter learnings…" aria-label="Filter learnings" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      </div>
      {error && <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {state === 'loading'
        ? <div className="py-12 text-center text-sm text-text-secondary">Loading…</div>
        : <LearnEntryList entries={visible} busy={busy} onDelete={(entry) => void remove(entry)} onEdit={edit} />}
    </PageShell>
  );
}
