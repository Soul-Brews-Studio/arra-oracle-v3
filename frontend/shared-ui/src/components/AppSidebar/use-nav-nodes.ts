import { useMemo } from 'react';
import { labelOf, useT } from '../../i18n';
import { useSections } from '../SectionNav';
import { sectionsToNodes, type SidebarNode } from './nodes';

/** The server menu as sidebar nodes, labels translated: the panel, the arrange mode and the top-bar shortcuts all read it. */
export function useNavNodes(): SidebarNode[] {
  const t = useT();
  const sections = useSections();
  return useMemo(() => sectionsToNodes(sections, (kind, text) => labelOf(kind === 'section' ? 'menu.section' : 'menu.tab', text, t)), [sections, t]);
}
