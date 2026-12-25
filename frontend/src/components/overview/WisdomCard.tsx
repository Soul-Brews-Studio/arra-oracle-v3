import { useEffect, useState } from 'react';
import { reflect } from '../../api/oracle';
import type { Document } from '../../api/oracle';
import { WisdomModal } from './WisdomModal';

// Inline keyframe styles for the wisdom card animations
const wisdomAnimationStyle = `
@keyframes wisdomPulse {
  0%, 100% { opacity: 0.5; transform: scale(1); }
  50% { opacity: 0.8; transform: scale(1.05); }
}
@keyframes orbGlow {
  0%, 100% { box-shadow: 0 0 12px rgba(167, 139, 250, 0.6), 0 0 24px rgba(167, 139, 250, 0.3); }
  50% { box-shadow: 0 0 18px rgba(167, 139, 250, 0.8), 0 0 36px rgba(167, 139, 250, 0.5); }
}
@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
`;

/**
 * Oracle Wisdom on Summary: one random learning, click for the whole document. It loads on its own (reflect() takes
 * about a second), so the count cards above no longer wait for it (2026-12-08). Moved out of pages/Overview.tsx.
 */
export function WisdomCard() {
  const [wisdom, setWisdom] = useState<Document | null>(null);
  const [showModal, setShowModal] = useState(false);

  async function refreshWisdom() {
    const data = await reflect().catch(() => null);
    // Only set wisdom if it has content (not an error response)
    if (data && 'content' in data) setWisdom(data);
  }
  useEffect(() => { void refreshWisdom(); }, []);

  if (!wisdom) return null;
  return (
    <>
      <style>{wisdomAnimationStyle}</style>
      <div
        className="relative rounded-[20px] p-[2px] mb-8 overflow-hidden cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_32px_rgba(167,139,250,0.2)]"
        style={{
          background: 'var(--wisdom-frame, linear-gradient(145deg, rgba(15, 10, 25, 0.9), rgba(25, 15, 40, 0.8)))',
          border: '1px solid rgba(167, 139, 250, 0.3)',
        }}
        onClick={() => setShowModal(true)}
      >
        {/* Gradient overlay */}
        <div
          className="absolute inset-0 rounded-[20px] pointer-events-none"
          style={{ background: 'linear-gradient(135deg, rgba(167, 139, 250, 0.2), transparent 50%, rgba(139, 92, 246, 0.1))' }}
        />

        {/* Glow animation */}
        <div
          className="absolute pointer-events-none"
          style={{
            top: '-50%', left: '-50%', width: '200%', height: '200%',
            background: 'radial-gradient(circle at 30% 30%, rgba(167, 139, 250, 0.15) 0%, transparent 50%)',
            animation: 'wisdomPulse 8s ease-in-out infinite',
          }}
        />

        {/* Inner content */}
        <div
          className="relative rounded-[18px] p-8"
          style={{ background: 'var(--wisdom-inner, linear-gradient(180deg, rgba(20, 15, 35, 0.95), rgba(15, 10, 25, 0.98)))' }}
        >
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[1.5px] text-[rgba(167,139,250,0.9)]">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{
                  background: 'linear-gradient(135deg, #a78bfa, #7c3aed)',
                  animation: 'orbGlow 2s ease-in-out infinite',
                }}
              />
              <span>Oracle Wisdom</span>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); refreshWisdom(); }}
              className="flex items-center justify-center p-2 rounded-lg cursor-pointer transition-all duration-300 hover:rotate-180"
              style={{
                background: 'rgba(167, 139, 250, 0.1)',
                border: '1px solid rgba(167, 139, 250, 0.3)',
                color: 'rgba(167, 139, 250, 0.8)',
              }}
              title="New wisdom"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
              </svg>
            </button>
          </div>

          {/* Quote */}
          <div className="relative px-6">
            <span
              className="absolute font-serif text-[64px] leading-[0] text-[rgba(167,139,250,0.2)]"
              style={{ top: '20px', left: '-8px' }}
            >"</span>
            <p className="text-xl leading-[1.8] font-normal m-0 py-2" style={{ color: 'var(--wisdom-ink, rgba(255, 255, 255, 0.95))', textShadow: 'var(--wisdom-shadow, 0 1px 2px rgba(0, 0, 0, 0.3))' }}>
              {wisdom.content.length > 200
                ? wisdom.content.slice(0, 200).trim() + '...'
                : wisdom.content}
            </p>
            <span
              className="absolute font-serif text-[64px] leading-[0] text-[rgba(167,139,250,0.2)]"
              style={{ bottom: '-10px', right: '-8px' }}
            >"</span>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between mt-6 pt-5" style={{ borderTop: '1px solid rgba(167, 139, 250, 0.15)' }}>
            <div className="flex items-center gap-3">
              <span
                className="py-1.5 px-3.5 rounded-[20px] text-[11px] font-semibold uppercase tracking-wide text-[color:var(--wisdom-tag,#c4b5fd)]"
                style={{
                  background: 'linear-gradient(135deg, rgba(167, 139, 250, 0.3), rgba(139, 92, 246, 0.2))',
                  border: '1px solid rgba(167, 139, 250, 0.3)',
                }}
              >{wisdom.type}</span>
              {wisdom.concepts && wisdom.concepts.length > 0 && (
                <div className="flex gap-2 flex-wrap">
                  {wisdom.concepts.slice(0, 4).map(c => (
                    <span
                      key={c}
                      className="py-[5px] px-3 rounded-[14px] text-[11px] text-[color:var(--wisdom-chip,rgb(255_255_255/0.6))] transition-all duration-200 hover:text-text-primary"
                      style={{
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                      }}
                    >{c}</span>
                  ))}
                </div>
              )}
            </div>
            <span className="text-xs text-[rgba(167,139,250,0.6)] italic">Click to read full</span>
          </div>
        </div>
      </div>
      {showModal && <WisdomModal wisdom={wisdom} onClose={() => setShowModal(false)} />}
    </>
  );
}
