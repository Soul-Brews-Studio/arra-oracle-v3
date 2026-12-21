// One model picker for every search page (#3179): Search, and the Query tab of Vector.
import { Segmented, UI, formatN, useT } from '@ui-oracle/shared-ui';
import type { PaletteCollection } from '../palette/collections';
import { modelOptions, type ModelOption } from './options';

interface SelectProps {
  options: ModelOption[];
  value: string;
  onChange: (value: string) => void;
  /** The control's accessible name. */
  label: string;
  /** Shown, disabled, while there is nothing to choose from. */
  placeholder?: string;
  className?: string;
}

/**
 * The control itself: daisyUI `select-sm`, the height of the `input-sm` beside it. It is as wide as the cell its page
 * gives it and never wider (`w-full min-w-0`), so on a phone it sits under the input instead of pushing the page sideways.
 */
export function ModelSelect({ options, value, onChange, label, placeholder = '', className = '' }: SelectProps) {
  const empty = options.length === 0;
  return (
    <select aria-label={label} title={label} disabled={empty} value={empty ? '' : value}
      onChange={(event) => onChange(event.target.value)} className={`${UI.select} w-full min-w-0 ${className}`}>
      {empty && <option value="">{placeholder}</option>}
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

interface PickerProps {
  /** The server's enabled collections, the primary first (useModelChoices). */
  collections: PaletteCollection[];
  /** The chosen entry (chosenModel). */
  value: string;
  onChange: (value: string) => void;
  /** false on a page whose endpoint cannot answer `multi`. */
  multi?: boolean;
  placeholder?: string;
  className?: string;
}

/** Up to this many models are buttons side by side; more fall back to the list. */
export const SEGMENT_MAX = 4;

export function ModelPicker({ collections, value, onChange, multi = true, placeholder, className }: PickerProps) {
  const t = useT();
  const options = modelOptions(collections, { multi: t('search.model.multi'), count: formatN }, multi);
  // A handful of models: one click, every choice in sight (Nat 2026-12-21: "ตรงนี้ไม่น่าใช่ drop down"). Many: the list.
  if (options.length > 0 && options.length <= SEGMENT_MAX) {
    return <Segmented items={options.map((o) => ({ key: o.value, label: o.label }))} value={value} onChange={onChange} label={t('search.model.label')} className={className} />;
  }
  return (
    <ModelSelect options={options} value={value} onChange={onChange} label={t('search.model.label')}
      placeholder={placeholder} className={className} />
  );
}
