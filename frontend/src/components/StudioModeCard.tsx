import { useState } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import { SOUND_KEY, soundOn } from './mode-shortcut/sound';

/**
 * Settings, Shortcuts: the Advanced switch lives in the header (ModePill), so this card only explains the arrow shortcuts and
 * keeps the sound switch (Nat 2026-12-21: the two mode controls were a duplicate).
 */
export function StudioModeCard() {
  const t = useT();
  const [sound, setSound] = useState(soundOn);
  const flipSound = (on: boolean) => { try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* private mode */ } setSound(on); };
  return (
    <div className={`${UI.card} mb-6`} data-studio-mode-card>
      <h2 className="text-lg font-semibold text-text-primary mb-2">{t('settings.mode.title')}</h2>
      <p className="py-2 text-[13px] text-text-secondary">{t('settings.mode.hint')}</p>
      <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-border pt-3 mt-2 text-[13px] text-text-secondary" data-shortcut-sound>
        <span>{t('settings.mode.sound')}</span>
        <input type="checkbox" className={UI.toggle} checked={sound} onChange={(e) => flipSound(e.target.checked)} />
      </label>
    </div>
  );
}
