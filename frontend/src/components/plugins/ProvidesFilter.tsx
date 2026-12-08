/** A row of chips to filter a plugin list by what it provides (embedder, page, mcp, ...). One picked at a time; "all" clears. */
const CHIP = 'rounded-full border px-2.5 py-0.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export function ProvidesFilter({ values, counts, total, picked, onPick }: {
  values: string[];
  total: number;
  counts: Record<string, number>;
  picked: string | null;
  onPick: (value: string | null) => void;
}) {
  if (!values.length) return null;
  const chip = (value: string | null, label: string, count: number) => {
    const on = picked === value;
    return (
      <button
        key={label}
        type="button"
        aria-pressed={on}
        onClick={() => onPick(on ? null : value)}
        className={`${CHIP} ${on ? 'border-accent/60 bg-accent/15 text-text-primary' : 'border-border text-text-secondary hover:text-text-primary'}`}
      >
        {label} <span className="text-text-muted">{count}</span>
      </button>
    );
  };
  return (
    <div role="group" aria-label="Filter by what a plugin provides" className="mb-4 flex flex-wrap items-center gap-2">
      <span className="text-xs text-text-muted">Provides</span>
      {chip(null, 'all', total)}
      {values.map((value) => chip(value, value, counts[value] ?? 0))}
    </div>
  );
}
