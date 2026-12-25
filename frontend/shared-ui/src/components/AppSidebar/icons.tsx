import type { ReactNode } from 'react';

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);

/** The rail shows one icon per section. Known sections get a drawing; any other (a plugin's own) gets its first letter. */
export const ICONS: Record<string, ReactNode> = {
  overview: svg(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>),
  search: svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>),
  memory: svg(<><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /><path d="M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>),
  workspace: svg(<><rect x="3" y="4" width="18" height="14" rx="2" /><path d="M8 21h8M12 18v3" /></>),
  history: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  plugins: svg(<><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5" /><path d="M12 13v8" /></>),
  hub: svg(<><circle cx="12" cy="12" r="2.5" /><circle cx="5" cy="6" r="2" /><circle cx="19" cy="6" r="2" /><circle cx="12" cy="20" r="2" /><path d="m6.6 7.4 3.4 3m7.4-3-3.4 3M12 14.5V18" /></>),
  feed: svg(<><path d="M5 5h14M5 10h14M5 15h9M5 20h6" /></>),
  connect: svg(<><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>),
  views: svg(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
  system: svg(<><rect x="3" y="4" width="18" height="6.5" rx="2" /><rect x="3" y="13.5" width="18" height="6.5" rx="2" /><path d="M7 7.25h.01M7 16.75h.01" /></>),
  settings: svg(<><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>),
};

export function SectionIcon({ sectionKey, label }: { sectionKey: string; label: string }) {
  return ICONS[sectionKey] ?? <span aria-hidden="true" className="sb-mono">{Array.from(label)[0]?.toUpperCase() ?? '?'}</span>;
}

export const Chevron = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
);

/** Two chevrons: pointing left collapses to the rail, pointing right expands it. */
export const FoldIcon = ({ collapsed }: { collapsed: boolean }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {collapsed ? <path d="m13 6 6 6-6 6M5 6l6 6-6 6" /> : <path d="m11 6-6 6 6 6M19 6l-6 6 6 6" />}
  </svg>
);

const small = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
export const GripIcon = () => small(<><circle cx="9" cy="6" r="1" /><circle cx="15" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="9" cy="18" r="1" /><circle cx="15" cy="18" r="1" /></>);
export const UpIcon = () => small(<path d="m6 15 6-6 6 6" />);
export const DownIcon = () => small(<path d="m6 9 6 6 6-6" />);
export const EyeIcon = () => small(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>);
/** Arrange: three bars with a handle on the left. */
export const ArrangeIcon = () => small(<><path d="M10 6h10M10 12h10M10 18h10" /><path d="m4 9 2-3 2 3M4 15l2 3 2-3" /></>);
export const HideIcon = () => small(<><path d="M3 3l18 18" /><path d="M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 7.6A17 17 0 0 0 2 12s3.5 6 10 6a10 10 0 0 0 4-.8" /></>);
/** Pin: a drawing pin, for the top-bar shortcuts. */
export const PinIcon = () => small(<><path d="M9 3h6l-1 6 3 3H7l3-3z" /><path d="M12 12v9" /></>);
