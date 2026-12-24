import { useState } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import type { Tier, TierFade, TierSearch } from '../../api/tiers';
import { PALETTE, fromText, parseFrom, parsePeers, peersText } from './editorModel';
import { TierToolFields } from './TierToolFields';

const SEARCH: [TierSearch, string][] = [['boost', 'boost'], ['normal', 'normal'], ['ask', 'ask'], ['hidden', 'hidden']];
const FADE: [TierFade, string][] = [['never', 'never'], ['slow', 'slow'], ['normal', 'normal'], ['fast', 'fast']];

function Segmented<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: [V, string][]; onChange: (value: V) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex overflow-hidden rounded-lg border border-border">
      {options.map(([option, text]) => (
        <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => onChange(option)}
          className={`flex-1 cursor-pointer border-r border-border px-2 py-1.5 text-sm last:border-r-0 ${value === option ? 'bg-accent text-white' : 'bg-bg-card text-text-secondary hover:text-text-primary'}`}>{text}</button>
      ))}
    </div>
  );
}

export interface DrawerProps {
  tier: Tier;
  isNew: boolean;
  problem: 'label' | 'key' | 'dup' | 'tool' | null;
  /** The server's refusal of the last Save: the drawer covers the page's own error line. */
  error?: string;
  busy: boolean;
  onChange: (patch: Partial<Tier>, label?: string) => void;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const field = 'grid gap-1.5';
const cap = 'text-sm font-medium text-text-primary';

/** The edit panel (right side, 420 px; full width on phones). An overlay, so the page keeps its one scrollbar. */
export function TierDrawer({ tier, isNew, problem, error, busy, onChange, onSave, onDelete, onClose }: DrawerProps) {
  const t = useT();
  const [fromDraft, setFromDraft] = useState(fromText(tier.from));
  const [peersDraft, setPeersDraft] = useState(peersText(tier.shared));
  // literal keys, so the i18n check can read every one (tests/build/i18n-keys.test.ts)
  const SEARCH_WORD: Record<TierSearch, string> = { boost: t('tiers.simple.seg.search.boost'), normal: t('tiers.simple.seg.search.normal'), ask: t('tiers.simple.seg.search.ask'), hidden: t('tiers.simple.seg.search.hidden') };
  const FADE_WORD: Record<TierFade, string> = { never: t('tiers.simple.seg.fade.never'), slow: t('tiers.simple.seg.fade.slow'), normal: t('tiers.simple.seg.fade.normal'), fast: t('tiers.simple.seg.fade.fast'), none: t('tiers.simple.seg.fade.none') };
  const search = (value: TierSearch) => SEARCH_WORD[value];
  const fade = (value: TierFade) => FADE_WORD[value];
  const fadeOptions: [TierFade, string][] = [...FADE, ...(tier.fade === 'none' ? [['none', t('tiers.simple.seg.fade.none')] as [TierFade, string]] : [])].map(([v]) => [v, fade(v)]);
  const bad = (name: 'label' | 'key') => (problem === name || (name === 'key' && problem === 'dup') ? '!border-red-400' : '');
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label={t('tiers.simple.close')} className="absolute inset-0 cursor-default bg-black/50" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label={tier.label || tier.key} className="relative flex h-full w-full flex-col border-l border-border bg-bg-primary shadow-xl sm:w-[420px]">
        <header className="flex items-center gap-3 border-b border-border px-5 py-4">
          <span aria-hidden="true" className="size-3.5 rounded-full border border-border" style={{ background: tier.color }} />
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold text-text-primary">{tier.label || t('tiers.simple.newTier')}</h2>
          <button type="button" aria-label={t('tiers.simple.close')} onClick={onClose} className="cursor-pointer text-xl text-text-muted hover:text-text-primary">×</button>
        </header>
        <div className="grid flex-1 content-start gap-5 overflow-y-auto px-5 py-5">
          <label className={field}><span className={cap}>{t('tiers.editor.name')}</span>
            <input className={`${UI.input} ${bad('label')}`} value={tier.label} aria-invalid={problem === 'label'} placeholder={t('tiers.editor.namePlaceholder')} onChange={(e) => onChange({}, e.currentTarget.value)} />
          </label>
          <label className={field}><span className={cap}>{t('tiers.simple.keyInNote')}</span>
            <input className={`${UI.input} font-mono ${bad('key')} ${isNew ? '' : 'cursor-not-allowed !text-text-muted'}`} readOnly={!isNew} value={tier.key} aria-invalid={problem === 'key' || problem === 'dup'}
              title={isNew ? undefined : t('tiers.editor.keyLocked')} onChange={(e) => onChange({ key: e.currentTarget.value.toLowerCase() })} />
            <span className="font-mono text-xs text-text-muted">tier: {tier.key}</span>
          </label>
          <div className={field}><span className={cap}>{t('tiers.simple.inSearch')}</span>
            <Segmented label={t('tiers.simple.inSearch')} value={tier.search} options={SEARCH.map(([v]) => [v, search(v)])} onChange={(v) => onChange({ search: v })} /></div>
          <div className={field}><span className={cap}>{t('tiers.simple.fades')}</span>
            <Segmented label={t('tiers.simple.fades')} value={tier.fade} options={fadeOptions} onChange={(v) => onChange({ fade: v })} /></div>
          <label className={field}><span className={cap}>{t('tiers.simple.folders')}</span>
            <input className={`${UI.input} font-mono text-xs`} value={fromDraft} placeholder={t('tiers.editor.fromPlaceholder')} aria-label={t('tiers.editor.from')}
              onChange={(e) => { setFromDraft(e.currentTarget.value); onChange({ from: parseFrom(e.currentTarget.value) }); }} />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-3"><span className="text-sm text-text-primary">{t('tiers.simple.agentsOnlySwitch')}</span>
            <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={tier.agents_only === true} onChange={(e) => onChange({ agents_only: e.currentTarget.checked })} /></label>
          <label className="flex cursor-pointer items-center justify-between gap-3"><span className="text-sm text-text-primary">{t('tiers.simple.sharedSwitch')}</span>
            <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={tier.shared === true} onChange={(e) => onChange({ shared: e.currentTarget.checked || (parsePeers(peersDraft).length ? parsePeers(peersDraft) : false) })} /></label>
          {tier.shared !== true && <label className={field}><span className={cap}>{t('tiers.simple.sharedPeers')}</span>
            <input className={`${UI.input} font-mono text-xs`} value={peersDraft} placeholder="white, neo" aria-label={t('tiers.simple.sharedPeers')}
              onChange={(e) => { const peers = parsePeers(e.currentTarget.value); setPeersDraft(e.currentTarget.value); onChange({ shared: peers.length ? peers : false }); }} />
            <span className="text-xs text-text-muted">{t('tiers.simple.sharedPeersHint')}</span>
          </label>}
          <TierToolFields tool={tier.tool} bad={problem === 'tool'} onChange={(tool) => onChange({ tool })} />
          <div className={field}><span className={cap}>{t('tiers.editor.color')}</span>
            <div className="flex flex-wrap items-center gap-2">
              {PALETTE.map((color) => (
                <button key={color} type="button" aria-label={color} aria-pressed={tier.color.toUpperCase() === color} onClick={() => onChange({ color })}
                  className={`size-6 cursor-pointer rounded-full border ${tier.color.toUpperCase() === color ? 'border-text-primary' : 'border-border'}`} style={{ background: color }} />
              ))}
              <input type="color" aria-label={t('tiers.simple.customColor')} value={tier.color} onChange={(e) => onChange({ color: e.currentTarget.value.toUpperCase() })} className="size-7 cursor-pointer rounded border border-border bg-transparent p-0" />
            </div>
          </div>
          {problem && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{problem === 'label' ? t('tiers.editor.problemLabel') : problem === 'key' ? t('tiers.editor.problemKey') : problem === 'tool' ? t('tiers.editor.problemTool') : t('tiers.editor.problemDup')}</p>}
          {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
        </div>
        <footer className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
          {!isNew && !tier.locked ? <button type="button" onClick={onDelete} className="cursor-pointer text-sm text-red-400 hover:text-red-300">{t('tiers.simple.delete')}</button> : <span />}
          <button type="button" className={`${UI.btnPrimary} cursor-pointer`} disabled={busy} onClick={onSave}>{busy ? t('tiers.editor.saving') : t('tiers.editor.save')}</button>
        </footer>
      </aside>
    </div>
  );
}
