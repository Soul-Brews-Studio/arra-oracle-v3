import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AppLink as Link } from '@ui-oracle/shared-ui';
import { stripProjectPrefix } from '../../api/oracle';
import type { Document } from '../../api/oracle';

/** The full wisdom document over the page (moved out of pages/Overview.tsx unchanged, 2026-12-08). */
export function WisdomModal({ wisdom, onClose }: { wisdom: Document; onClose: () => void }) {
  const setShowModal = (open: boolean) => { if (!open) onClose(); };
  return (
  <div
    className="fixed inset-0 flex items-center justify-center z-[1000] p-6"
    style={{
      background: 'rgba(0, 0, 0, 0.8)',
      backdropFilter: 'blur(8px)',
      animation: 'fadeIn 0.2s ease',
    }}
    onClick={() => setShowModal(false)}
  >
    <div
      className="w-full max-w-[700px] max-h-[80vh] flex flex-col rounded-[20px]"
      style={{
        background: 'linear-gradient(180deg, rgba(25, 20, 40, 0.98), rgba(15, 10, 25, 0.99))',
        border: '1px solid rgba(167, 139, 250, 0.3)',
        animation: 'slideUp 0.3s ease',
        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.5), 0 0 48px rgba(167, 139, 250, 0.15)',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Modal header */}
      <div className="flex items-center justify-between px-7 py-6" style={{ borderBottom: '1px solid rgba(167, 139, 250, 0.15)' }}>
        <div className="flex items-center gap-2.5 text-sm font-semibold uppercase tracking-[1.5px] text-[rgba(167,139,250,0.9)]">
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
          onClick={() => setShowModal(false)}
          className="flex items-center justify-center p-2 rounded-lg cursor-pointer transition-all duration-200 hover:bg-white/10 hover:text-white/90"
          style={{
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            color: 'rgba(255, 255, 255, 0.6)',
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>

      {/* Modal content - markdown */}
      <div className="px-7 py-7 overflow-y-auto flex-1 text-white/90 text-base leading-[1.8] [&_h1]:text-[#c4b5fd] [&_h2]:text-[#c4b5fd] [&_h3]:text-[#c4b5fd] [&_h1]:mt-6 [&_h2]:mt-6 [&_h3]:mt-6 [&_h1]:mb-3 [&_h2]:mb-3 [&_h3]:mb-3 [&_h1:first-child]:mt-0 [&_h2:first-child]:mt-0 [&_h3:first-child]:mt-0 [&_p]:mb-4 [&_code]:bg-[rgba(167,139,250,0.15)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-sm [&_code]:text-[#e9d5ff] [&_pre]:bg-black/40 [&_pre]:border [&_pre]:border-[rgba(167,139,250,0.2)] [&_pre]:rounded-lg [&_pre]:p-4 [&_pre]:overflow-x-auto [&_pre]:my-4 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-[13px] [&_pre_code]:text-white/85 [&_ul]:my-4 [&_ul]:pl-6 [&_ol]:my-4 [&_ol]:pl-6 [&_li]:mb-2 [&_strong]:text-[#c4b5fd] [&_a]:text-[#a78bfa] [&_a]:underline [&_blockquote]:border-l-[3px] [&_blockquote]:border-[rgba(167,139,250,0.5)] [&_blockquote]:my-4 [&_blockquote]:pl-4 [&_blockquote]:text-white/70 [&_blockquote]:italic [&_table]:w-full [&_table]:border-collapse [&_table]:my-4 [&_table]:text-sm [&_th]:border [&_th]:border-[rgba(167,139,250,0.2)] [&_th]:px-4 [&_th]:py-3 [&_th]:text-left [&_th]:bg-[rgba(167,139,250,0.15)] [&_th]:text-[#c4b5fd] [&_th]:font-semibold [&_th]:uppercase [&_th]:text-xs [&_th]:tracking-wide [&_td]:border [&_td]:border-[rgba(167,139,250,0.2)] [&_td]:px-4 [&_td]:py-3 [&_td]:text-left [&_tr:nth-child(even)]:bg-white/[0.02] [&_tr:hover]:bg-[rgba(167,139,250,0.08)] [&_hr]:border-none [&_hr]:border-t [&_hr]:border-[rgba(167,139,250,0.2)] [&_hr]:my-6">
        <Markdown remarkPlugins={[remarkGfm]}>{wisdom.content}</Markdown>
      </div>

      {/* Modal footer */}
      <div className="flex flex-col gap-3 px-7 py-5" style={{ borderTop: '1px solid rgba(167, 139, 250, 0.15)' }}>
        <div className="flex items-center gap-3 flex-wrap">
          <span
            className="py-1.5 px-3.5 rounded-[20px] text-[11px] font-semibold uppercase tracking-wide text-[#c4b5fd]"
            style={{
              background: 'linear-gradient(135deg, rgba(167, 139, 250, 0.3), rgba(139, 92, 246, 0.2))',
              border: '1px solid rgba(167, 139, 250, 0.3)',
            }}
          >{wisdom.type}</span>
          {wisdom.concepts && wisdom.concepts.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              {wisdom.concepts.map(c => (
                <span
                  key={c}
                  className="py-[5px] px-3 rounded-[14px] text-[11px] text-white/60 transition-all duration-200 hover:text-white/80"
                  style={{
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                  }}
                >{c}</span>
              ))}
            </div>
          )}
        </div>
        {wisdom.source_file && (
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <span className="text-text-muted">Source:</span>
            <Link
              to={`/doc/${encodeURIComponent(wisdom.id)}`}
              onClick={() => setShowModal(false)}
              className="font-mono text-[11px] text-accent px-2 py-1 rounded transition-all duration-200 hover:bg-[rgba(167,139,250,0.2)] hover:underline cursor-pointer"
              style={{ background: 'rgba(167, 139, 250, 0.1)' }}
              title="Open full document"
            >{stripProjectPrefix(wisdom.source_file, wisdom.project)}</Link>
          </div>
        )}
        <div className="flex justify-end">
          <Link
            to={`/doc/${encodeURIComponent(wisdom.id)}`}
            onClick={() => setShowModal(false)}
            className="text-xs text-accent hover:underline"
          >Open full document →</Link>
        </div>
      </div>
    </div>
  </div>
  );
}
