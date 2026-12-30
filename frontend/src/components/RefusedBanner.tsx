import { loadAgain, useT, type SpaceRefusal } from '@ui-oracle/shared-ui';
import { refusalTitle } from './refusal-title';
import { TopLine } from './TopLine';

/** Refused while pages are open: they stay, with what a person has typed on them. Loading the page again leads to the notice with the ways on. */
export function RefusedBanner({ refusal }: { refusal: SpaceRefusal }) {
  const t = useT();
  return (
    <TopLine role="alert" data-space-refused-late={refusal.reason} button={t('state.loadAgain')} onPress={loadAgain}>
      <strong className="font-semibold">{refusalTitle(t, refusal)}</strong>{' · '}{t('gate.refused.late')}
    </TopLine>
  );
}
