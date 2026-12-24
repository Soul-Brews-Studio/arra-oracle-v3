import type { SpaceRefusal, TFunction } from '@ui-oracle/shared-ui';

/** What was refused, in one line: the head of the notice (RefusedLanding) and of the line above open pages (RefusedBanner). */
export function refusalTitle(t: TFunction, { space, reason }: SpaceRefusal): string {
  if (reason === 'closed') return space ? t('gate.refused.titleClosed', { space }) : t('gate.refused.titleServer');
  return space ? t('gate.refused.title', { space }) : t('gate.refused.titleDefault');
}

export function refusalReasonText(t: TFunction, { reason, words }: SpaceRefusal): string {
  if (reason === 'closed') return t('gate.refused.closed', { words });
  return reason === 'no-token' ? t('gate.refused.no-token') : t('gate.refused.wrong-token');
}
