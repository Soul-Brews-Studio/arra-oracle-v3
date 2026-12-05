import type { FormEvent } from 'react';
import { EmptyState } from '@ui-oracle/shared-ui';
import type { LearnEntry } from '../../api/learn';
import { patternFromForm, type LearnFormState } from './learnModel';

const inputClass = 'w-full bg-bg-secondary border border-border text-text-primary px-3.5 py-3 rounded-lg text-[15px] font-[inherit] outline-none focus:border-accent transition-colors duration-200 placeholder:text-text-muted';
const labelClass = 'flex flex-col gap-2 text-text-secondary text-sm';
const primary = 'bg-accent border-none text-white px-4 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors duration-200 hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed';
const ghost = 'bg-transparent border border-border text-text-secondary px-3 py-1.5 rounded-lg text-[13px] cursor-pointer transition-colors duration-200 hover:text-text-primary hover:border-accent disabled:opacity-50 disabled:cursor-not-allowed';
const danger = 'bg-transparent border border-[rgba(239,68,68,0.5)] text-[#ef4444] px-3 py-1.5 rounded-lg text-[13px] cursor-pointer transition-all duration-200 hover:bg-[rgba(239,68,68,0.1)] disabled:opacity-50 disabled:cursor-not-allowed';

export function LearnForm({ editing, form, saving, onChange, onCancel, onSubmit }: {
  editing: boolean;
  form: LearnFormState;
  saving: boolean;
  onChange: (form: LearnFormState) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const disabled = saving || !patternFromForm(form);
  return (
    <form className="mb-6 flex flex-col gap-4 rounded-xl border border-border bg-bg-card p-5" aria-label="Learn entry form" onSubmit={onSubmit}>
      <h2 className="text-base font-semibold text-text-primary">{editing ? 'Edit learning' : 'New learning'}</h2>
      <label className={labelClass}>
        Title
        <input className={inputClass} value={form.title} onChange={(event) => onChange({ ...form, title: event.currentTarget.value })} />
      </label>
      <label className={labelClass}>
        Content
        <textarea className={`${inputClass} min-h-36 resize-y`} value={form.content} onChange={(event) => onChange({ ...form, content: event.currentTarget.value })} />
      </label>
      <label className={labelClass}>
        Concepts
        <input className={inputClass} placeholder="comma, separated, concepts" value={form.concepts} onChange={(event) => onChange({ ...form, concepts: event.currentTarget.value })} />
      </label>
      <div className="flex gap-3">
        <button className={primary} disabled={disabled} type="submit">{saving ? 'Saving…' : editing ? 'Update learning' : 'Add learning'}</button>
        {editing && <button className={ghost} type="button" onClick={onCancel}>Cancel edit</button>}
      </div>
    </form>
  );
}

export function LearnEntryList({ entries, busy, onDelete, onEdit }: {
  entries: LearnEntry[];
  busy: boolean;
  onDelete: (entry: LearnEntry) => void;
  onEdit: (entry: LearnEntry) => void;
}) {
  if (!entries.length) return <EmptyState title="No learn entries">Create the first learning with the form above.</EmptyState>;
  return (
    <ul className="flex flex-col gap-3" aria-label="Learn entries">
      {entries.map((entry) => (
        <li key={entry.id} className="rounded-xl border border-border bg-bg-card p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3 className="break-words text-base font-semibold text-text-primary">{entry.title}</h3>
              <p className="mt-1 break-all font-mono text-[11px] text-text-muted">{entry.sourceFile}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button className={ghost} disabled={busy} type="button" onClick={() => onEdit(entry)}>Edit</button>
              <button className={danger} disabled={busy} type="button" onClick={() => onDelete(entry)}>Soft-delete</button>
            </div>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-text-secondary">{entry.content}</p>
          {entry.concepts.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {entry.concepts.map((concept) => <span key={concept} className="rounded-md bg-accent/10 px-2 py-0.5 font-mono text-[11px] text-accent">{concept}</span>)}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
