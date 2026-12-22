import { UI, useT } from '@ui-oracle/shared-ui';
import type { TierTool } from '../../api/tiers';
import { editTool } from './editorModel';

/** The tier's own MCP tool, `oracle_<verb>` (#3432): its name, when an agent should use it, and whether a call must say who said it. */
export function TierToolFields({ tool, bad, onChange }: { tool?: TierTool; bad: boolean; onChange: (tool: TierTool | undefined) => void }) {
  const t = useT();
  const saidBy = tool?.said_by ?? 'required';
  const words: ['required' | 'optional', string][] = [['required', t('tiers.tool.required')], ['optional', t('tiers.tool.optional')]];
  const red = bad ? '!border-red-400' : '';
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-sm font-medium text-text-primary">{t('tiers.tool.title')}</legend>
      <label className="flex items-center gap-1">
        <span className="font-mono text-xs text-text-muted">oracle_</span>
        <input className={`${UI.input} min-w-0 flex-1 font-mono text-xs ${red}`} value={tool?.verb ?? ''} maxLength={31} placeholder="remember" aria-label={t('tiers.tool.verb')}
          onChange={(e) => onChange(editTool(tool, { verb: e.currentTarget.value.toLowerCase() }))} />
      </label>
      <textarea className={`${UI.input} text-sm ${red}`} rows={3} maxLength={500} value={tool?.description ?? ''} placeholder={t('tiers.tool.description')} aria-label={t('tiers.tool.description')}
        onChange={(e) => onChange(editTool(tool, { description: e.currentTarget.value }))} />
      {tool && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-text-primary">{t('tiers.tool.saidBy')}</span>
          <div role="radiogroup" aria-label={t('tiers.tool.saidBy')} className="flex overflow-hidden rounded-lg border border-border">
            {words.map(([value, word]) => (
              <button key={value} type="button" role="radio" aria-checked={saidBy === value} onClick={() => { if (value !== saidBy) onChange(editTool(tool, { said_by: value })); }}
                className={`cursor-pointer border-r border-border px-3 py-1.5 text-sm last:border-r-0 ${saidBy === value ? 'bg-accent text-white' : 'bg-bg-card text-text-secondary hover:text-text-primary'}`}>{word}</button>
            ))}
          </div>
        </div>
      )}
      <span className="text-xs text-text-muted">{t('tiers.tool.hint')}</span>
    </fieldset>
  );
}
