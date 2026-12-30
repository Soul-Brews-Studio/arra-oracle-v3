import type { Document } from '../../api/oracle';
import styles from '../CommandPalette.module.css';

const TYPE_COLORS: Record<string, string> = {
  learning: '#60a5fa',
  principle: '#c084fc',
  retro: '#4ade80',
  trace: '#38bdf8',
  thread: '#a78bfa',
  resonance: '#fb7185',
  handoff: '#22d3ee',
};

const scoreDisplay = (doc: Document) => {
  const parts: string[] = [];
  if (doc.score != null) parts.push(`${Math.round(doc.score * 100)}%`);
  if (doc.distance != null) parts.push(`d=${Math.round(doc.distance)}`);
  if (doc.model) parts.push(doc.model);
  return parts.join(' · ');
};

interface Props { doc: Document; rank: number; selected: boolean; expanded: boolean; onToggle: () => void; onOpen: () => void }

export function ResultCard({ doc, rank, selected, expanded, onToggle, onOpen }: Props) {
  const content = doc.content || '';
  const typeColor = TYPE_COLORS[doc.type] || '#888';
  return (
    <div className={`${styles.resultCard} ${selected ? styles.resultSelected : ''}`} onClick={onToggle} onDoubleClick={onOpen}>
      <div className={styles.resultHeader}>
        <span className={styles.rank}>#{rank}</span>
        <span className={styles.typeBadge} style={{ background: `${typeColor}20`, color: typeColor }}>{doc.type}</span>
        <span className={styles.resultMeta}>{scoreDisplay(doc)}</span>
        {doc.source && doc.source !== 'fts' && <span className={styles.sourceBadge}>{doc.source}</span>}
      </div>
      <div className={styles.resultContent} style={{ maxHeight: expanded ? 'none' : '2.8em' }}>
        {expanded ? content : content.slice(0, 150)}
        {!expanded && content.length > 150 ? '...' : ''}
      </div>
      {doc.source_file && (
        <div className={styles.resultSource}>
          {doc.source_file.length > 60 ? '...' + doc.source_file.slice(-57) : doc.source_file}
        </div>
      )}
    </div>
  );
}
