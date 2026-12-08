import { useEffect, useState, type FormEvent } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import type { LearnClient } from '../../api/learn';
import type { Tier } from '../../api/tiers';
import { isWritable } from './tiersModel';
import { emptyLearnForm, formFromEntry, notePayload, patternFromForm, type LearnFormState } from '../learn/learnModel';

interface Props {
  client: Pick<LearnClient, 'learnOne' | 'createLearn' | 'updateLearn'>;
  tiers: Tier[];
  /** The tab the panel opened from: the Tier select starts there. */
  tier: string;
  /** Set to edit that note (loaded by id, same flow as the old Learn page); null for a new note. */
  editId: string | null;
  onSaved: () => void;
  onClose: () => void;
}

const field = 'flex flex-col gap-2 text-sm text-text-secondary';

/** The New note / Edit panel (Paper S1): a drawer on the right with Tier, Title, Content, Concepts. Esc or Cancel closes it. */
export function NotePanel({ client, tiers, tier, editId, onSaved, onClose }: Props) {
  const t = useT();
  const [form, setForm] = useState<LearnFormState>(emptyLearnForm);
  const [chosen, setChosen] = useState(tier);
  const [state, setState] = useState<'loading' | 'ready' | 'saving'>(editId ? 'loading' : 'ready');
  const [error, setError] = useState('');

  useEffect(() => {
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  useEffect(() => {
    if (!editId) return;
    let live = true;
    client.learnOne(editId).then(
      (entry) => { if (live) { setForm(formFromEntry(entry)); setState('ready'); } },
      (cause) => { if (live) { setError(cause instanceof Error ? cause.message : String(cause)); setState('ready'); } },
    );
    return () => { live = false; };
  }, [client, editId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState('saving');
    setError('');
    try {
      const payload = notePayload(form, chosen);
      if (editId) await client.updateLearn(editId, payload);
      else await client.createLearn(payload);
      onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); setState('ready'); }
  }

  // Only tiers people may write on; editing a note that sits on an agents-only tier keeps that tier in the list.
  const on = tiers.filter((candidate) => isWritable(candidate) || (editId !== null && candidate.key === tier));
  const color = tiers.find((candidate) => candidate.key === chosen)?.color ?? '#8C8C8C';
  const disabled = state !== 'ready' || !patternFromForm(form);
  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/60" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form onSubmit={(event) => void submit(event)} aria-label={editId ? t('tiers.panel.edit') : t('tiers.panel.new')}
        className="flex h-full w-full max-w-[560px] flex-col gap-5 overflow-y-auto border-l border-border bg-bg-secondary px-8 py-8">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-text-primary">{editId ? t('tiers.panel.edit') : t('tiers.panel.new')}</h2>
          <button type="button" onClick={onClose} className="cursor-pointer text-sm text-text-muted hover:text-text-primary">Esc</button>
        </div>
        <label className={field}>
          {t('tiers.panel.tier')}
          <span className="relative flex items-center">
            <span aria-hidden="true" className="pointer-events-none absolute left-3 z-10 size-2 rounded-full" style={{ background: color }} />
            <select className={`${UI.select} w-full cursor-pointer pl-8`} value={chosen} onChange={(event) => setChosen(event.currentTarget.value)}>
              {on.map((candidate) => <option key={candidate.key} value={candidate.key}>{candidate.label}</option>)}
            </select>
          </span>
        </label>
        <label className={field}>
          {t('tiers.panel.title')}
          <input className={UI.input} value={form.title} onChange={(event) => setForm({ ...form, title: event.currentTarget.value })} autoFocus />
        </label>
        <label className={field}>
          {t('tiers.panel.content')}
          <textarea className={`${UI.textarea} min-h-56 resize-y`} value={form.content} onChange={(event) => setForm({ ...form, content: event.currentTarget.value })} />
        </label>
        <label className={field}>
          {t('tiers.panel.concepts')}
          <input className={UI.input} placeholder={t('tiers.panel.conceptsHint')} value={form.concepts} onChange={(event) => setForm({ ...form, concepts: event.currentTarget.value })} />
        </label>
        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
        <div className="flex items-center gap-3">
          <button type="submit" disabled={disabled} className={`${UI.btnPrimary} cursor-pointer`}>{state === 'saving' ? t('tiers.panel.saving') : t('tiers.panel.save')}</button>
          <button type="button" onClick={onClose} className={`${UI.btn} cursor-pointer`}>{t('tiers.panel.cancel')}</button>
          <span className="ml-auto font-mono text-xs text-text-muted">{t('tiers.panel.writes', { tier: chosen })}</span>
        </div>
      </form>
    </div>
  );
}
