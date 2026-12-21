import type { ReactNode } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import type { NeedState } from '../../plugins/dependencies';

/**
 * A status is words in a badge (#3164): the tint repeats what the words say and never stands in for them. `quiet` is
 * the kit's own badge (UI.badge); the three tones are the theme's success, warning and danger inks (index.css), which
 * keep their contrast in the light theme.
 */
export type Tone = 'ok' | 'warn' | 'bad' | 'quiet';

const TONED = 'badge badge-sm whitespace-nowrap font-normal';
const TONE: Record<Tone, string> = {
  ok: `${TONED} border-success/25 bg-success/10 text-success`,
  warn: `${TONED} border-warning/25 bg-warning/10 text-warning`,
  bad: `${TONED} border-red-400/30 bg-red-400/10 text-danger-ink`,
  quiet: `${UI.badge} whitespace-nowrap`,
};

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span data-tone={tone} className={TONE[tone]}>{children}</span>;
}

/**
 * Where a dependency stands: present, off or missing. `toInstall` is for an Available row, where a dependency that is
 * not here is no fault: the install brings it, so it reads "not installed" in the quiet tone.
 */
export function NeedBadge({ state, toInstall = false }: { state: NeedState; toInstall?: boolean }) {
  const t = useT();
  const label: Record<NeedState, string> = {
    present: t('plugin.needs.present'),
    off: t('plugin.needs.off'),
    missing: toInstall ? t('plugins.available.notInstalled') : t('plugin.needs.missing'),
  };
  const tone: Record<NeedState, Tone> = { present: 'ok', off: 'warn', missing: toInstall ? 'quiet' : 'bad' };
  return <StatusBadge tone={tone[state]}>{label[state]}</StatusBadge>;
}
