import { useEffect, useRef } from 'react';

/**
 * Publishes the header's real height as --app-header-h on <html>: SubNav sticks under it and full-screen scenes subtract
 * it (SCENE_HEIGHT). It lived in SectionSubnav, so a header without the section row (the subnav header) never set it and
 * SubNav guessed a literal 92px while the measured header bottom was 104 / 144 / 155 (grid review 2026-12-21).
 */
export function useHeaderHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const header = ref.current;
    if (!header || typeof ResizeObserver === 'undefined') return;
    const set = () => document.documentElement.style.setProperty('--app-header-h', `${header.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(header);
    return () => ro.disconnect();
  }, []);
  return ref;
}
