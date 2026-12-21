import { LanguageCard } from './LanguageCard';
import { StudioModeCard } from './StudioModeCard';
import { ChromeLayoutCard } from './ChromeLayoutCard';

/** The Settings cards about how Studio looks in this browser: language, Oracle / Advanced mode, menu layout. */
export function DisplayCards() {
  return (
    <>
      <LanguageCard />
      <StudioModeCard />
      <ChromeLayoutCard />
    </>
  );
}
