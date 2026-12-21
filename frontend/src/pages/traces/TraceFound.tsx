import type { TraceDetail } from '../../api/traces';
import { FilePreviewItem, useFilePreview } from './TraceFilePreview';

// Render a dig points section (shared between main trace and linked traces)
export function DigPoints({ trace, isLinked = false }: { trace: TraceDetail; isLinked?: boolean }) {
  const preview = useFilePreview();
  const { expandedFile, fileContent, loadingFile, toggleFilePreview } = preview;
  return (
    <div className="flex flex-col gap-8">
      {trace.foundFiles?.length > 0 && (
        <section className="bg-bg-card border border-border rounded-xl p-6">
          <h3 className="text-sm text-accent mb-5 uppercase tracking-wide">Files ({trace.foundFiles.length})</h3>
          <ul className="list-none p-0 m-0 flex flex-col gap-3">
            {trace.foundFiles.map((f, i) => (
              isLinked ? (
                <li key={i} className="flex flex-col">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-mono text-[13px] text-accent break-all">{f.path}</span>
                    {f.confidence && (
                      <span className="text-[11px] py-0.5 px-2 rounded" style={{ background: 'rgba(34, 197, 94, 0.2)', color: '#4ade80' }}>{f.confidence}</span>
                    )}
                    {f.matchReason && (
                      <span className="text-xs text-text-muted italic">{f.matchReason}</span>
                    )}
                  </div>
                </li>
              ) : <FilePreviewItem key={f.path} preview={preview} path={f.path} project={trace.project} f={f} />
            ))}
          </ul>
        </section>
      )}

      {trace.foundCommits?.length > 0 && (
        <section className="bg-bg-card border border-border rounded-xl p-6">
          <h3 className="text-sm text-accent mb-5 uppercase tracking-wide">Commits ({trace.foundCommits.length})</h3>
          {trace.project && (
            <div className="text-xs text-text-muted mb-3 font-mono">{trace.project}</div>
          )}
          <ul className="list-none p-0 m-0 flex flex-col gap-3">
            {trace.foundCommits.map((c, i) => {
              const repoMatch = c.message?.match(/^([a-zA-Z0-9_-]+):\s/);
              const org = trace.project?.split('/')[0] || 'LarisLabs';
              let targetProject = trace.project;
              if (repoMatch) {
                targetProject = `${org}/${repoMatch[1]}`;
              }
              const ghProject = targetProject?.includes('github.com') ? targetProject : `github.com/${targetProject}`;
              const commitUrl = targetProject ? `https://${ghProject}/commit/${c.hash}` : null;
              const displayHash = c.shortHash || c.hash?.slice(0, 7);
              return (
                <li key={i} className="flex items-start gap-3">
                  {commitUrl ? (
                    <a
                      href={commitUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-xs py-1 px-2 rounded text-accent no-underline shrink-0 transition-all duration-200 hover:text-white"
                      style={{ background: 'rgba(167, 139, 250, 0.15)' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(167, 139, 250, 0.3)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'rgba(167, 139, 250, 0.15)'; }}
                    >
                      {displayHash}
                    </a>
                  ) : (
                    <code className="font-mono text-xs py-1 px-2 rounded text-accent shrink-0" style={{ background: 'rgba(167, 139, 250, 0.15)' }}>
                      {displayHash}
                    </code>
                  )}
                  <span className="text-sm text-text-primary flex-1">{c.message}</span>
                  {c.date && <span className="text-xs text-text-muted shrink-0">{c.date}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {trace.foundIssues?.length > 0 && (
        <section className="bg-bg-card border border-border rounded-xl p-6">
          <h3 className="text-sm text-accent mb-5 uppercase tracking-wide">Issues ({trace.foundIssues.length})</h3>
          {trace.project && (
            <div className="text-xs text-text-muted mb-3 font-mono">{trace.project}</div>
          )}
          <ul className="list-none p-0 m-0 flex flex-col gap-3">
            {trace.foundIssues.map((issue, i) => {
              const issueUrl = issue.url || (trace.project ? `https://${trace.project}/issues/${issue.number}` : null);
              return (
                <li key={i} className="flex items-center gap-3">
                  <span
                    className="font-mono text-xs py-1 px-2 rounded shrink-0"
                    style={issue.state === 'open'
                      ? { background: 'rgba(34, 197, 94, 0.2)', color: '#4ade80' }
                      : { background: 'rgba(139, 92, 246, 0.2)', color: '#a78bfa' }
                    }
                  >
                    #{issue.number}
                  </span>
                  {issueUrl ? (
                    <a href={issueUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-text-primary no-underline hover:text-accent hover:underline">
                      {issue.title}
                    </a>
                  ) : (
                    <span className="text-sm text-text-primary">{issue.title}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!isLinked && trace.foundRetrospectives?.length > 0 && (
        <section className="bg-bg-card border border-border rounded-xl p-6">
          <h3 className="text-sm text-accent mb-5 uppercase tracking-wide">Retrospectives ({trace.foundRetrospectives.length})</h3>
          <ul className="list-none p-0 m-0 flex flex-col gap-3">
            {trace.foundRetrospectives.map((path, i) => (
              <li key={i} className="flex flex-col">
                <div
                  className={`flex items-center gap-3 flex-wrap cursor-pointer py-2 px-3 -my-2 -mx-3 rounded-md transition-colors duration-200 hover:bg-[rgba(167,139,250,0.1)] ${expandedFile === path ? 'bg-[rgba(167,139,250,0.15)]' : ''}`}
                  onClick={() => toggleFilePreview(path, null)}
                >
                  <span className="font-mono text-[13px] text-accent break-all">{path}</span>
                </div>
                {expandedFile === path && (
                  <div className="mt-3 bg-[rgba(0,0,0,0.3)] rounded-lg overflow-hidden">
                    {loadingFile ? (
                      <div className="p-4 text-text-muted italic">Loading...</div>
                    ) : (
                      <>
                        {fileContent ? (
                          <pre className="p-4 m-0 font-mono text-xs leading-normal text-text-secondary whitespace-pre-wrap break-words max-h-[400px] overflow-y-auto">{fileContent}</pre>
                        ) : (
                          <div className="py-3 px-4 text-text-muted italic text-[13px]">Retrospective not found</div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!isLinked && trace.foundLearnings?.length > 0 && (
        <section className="bg-bg-card border border-border rounded-xl p-6">
          <h3 className="text-sm text-accent mb-5 uppercase tracking-wide">Learnings ({trace.foundLearnings.length})</h3>
          <ul className="list-none p-0 m-0 flex flex-col gap-3">
            {trace.foundLearnings.map((item, i) => {
              const isFilePath = item.startsWith('ψ/') || item.includes('/memory/');
              if (!isFilePath) {
                return (
                  <li key={i} className="py-2.5 px-3.5 rounded text-[13px] text-text-primary mb-2 border-l-[3px] border-l-accent" style={{ background: 'rgba(167, 139, 250, 0.1)' }}>{item}</li>
                );
              }
              return <FilePreviewItem key={item} preview={preview} path={item} project={trace.project} />;
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
