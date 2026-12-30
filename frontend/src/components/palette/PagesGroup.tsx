import type { PageMatch } from './menuMatch';
import styles from '../CommandPalette.module.css';

/** The "Pages" group at the top of the palette: section › label, one row each. */
export function PagesGroup({ title, pages, selected, onPick }: { title: string; pages: PageMatch[]; selected: number; onPick: (path: string) => void }) {
  if (!pages.length) return null;
  return (
    <div data-testid="palette-pages">
      <div className={styles.pagesLabel}>{title}</div>
      {pages.map((p, i) => (
        <div key={p.path} role="link" tabIndex={0} className={`${styles.resultCard} ${i === selected ? styles.resultSelected : ''}`}
          onClick={() => onPick(p.path)} onKeyDown={(e) => { if (e.key === 'Enter') onPick(p.path); }}>
          {p.section} › {p.label}
        </div>
      ))}
    </div>
  );
}
