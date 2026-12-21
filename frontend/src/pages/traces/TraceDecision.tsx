/** The insight a distilled trace keeps (its awakening). */
export function Awakening({ text }: { text: string }) {
  return (
    <div className="rounded-xl p-6 mb-8" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
      <h3 className="text-sm mb-3 uppercase tracking-wide" style={{ color: '#fbbf24' }}>Awakening</h3>
      <p className="text-text-primary leading-relaxed">{text}</p>
    </div>
  );
}
