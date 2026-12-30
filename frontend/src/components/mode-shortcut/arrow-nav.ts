import { useEffect } from 'react';

/**
 * Move through the menu with the arrows (Nat 2026-12-21: "ถ้ามันเพิ่งกดเข้าเมนูไป กดซ้ายขวา ... มันควรจะเลื่อนตามเมนูให้ด้วย ... control
 * เมนูจาก arrow keyboard"). After a menu link has the focus (you clicked it, or tabbed to it), ← → go to the previous / next page
 * of that row in the header (`data-arrow-nav="x"`: the sections, the section's pages), ↑ ↓ through the sidebar list
 * (`data-arrow-nav="y"`). The next link is focused and opened at once.
 */
export type NavAxis = 'x' | 'y';
const KEYS: Record<NavAxis, [string, string]> = { x: ['ArrowLeft', 'ArrowRight'], y: ['ArrowUp', 'ArrowDown'] };

/** The link the key moves to in this row, or null (not this row's axis, not a link of the row, or the row's end). */
export function nextMenuLink<T>(links: T[], current: T, key: string, axis: NavAxis): T | null {
  const [back, forward] = KEYS[axis];
  if (key !== back && key !== forward) return null;
  const at = links.indexOf(current);
  if (at < 0) return null;
  return links[at + (key === forward ? 1 : -1)] ?? null;
}

export function useArrowMenuNav(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const here = document.activeElement as HTMLElement | null;
      const row = here?.closest?.('[data-arrow-nav]') as HTMLElement | null;
      if (!here || !row) return;
      const axis = row.dataset.arrowNav === 'y' ? 'y' : 'x';
      const links = [...row.querySelectorAll<HTMLElement>('a[href]')].filter((a) => a.offsetParent !== null || a.getClientRects().length > 0);
      const next = nextMenuLink(links, here, e.key, axis);
      if (!next) return;
      e.preventDefault();
      next.focus();
      next.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
