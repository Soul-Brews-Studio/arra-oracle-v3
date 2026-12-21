import { useState } from 'react';
import { getDocDisplayInfo } from '../../utils/docDisplay';
import { API_BASE } from '../../api/oracle';

/** One open file preview at a time: its path, content, GitHub link and related concepts. */
export function useFilePreview() {
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [fileGithubUrl, setFileGithubUrl] = useState<string | null>(null);
  const [fileConcepts, setFileConcepts] = useState<string[]>([]);
  const [fileProject, setFileProject] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  async function toggleFilePreview(path: string, project: string | null) {
    if (expandedFile === path) {
      setExpandedFile(null);
      setFileContent(null);
      setFileGithubUrl(null);
      setFileConcepts([]);
      setFileProject(null);
      return;
    }

    setExpandedFile(path);
    setFileContent(null);
    setFileGithubUrl(null);
    setFileConcepts([]);
    setFileProject(project);
    setLoadingFile(true);

    // Always compute GitHub URL if project available
    let ghUrl: string | null = null;
    if (project) {
      const isRepoRef = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(path);
      if (isRepoRef) {
        ghUrl = `https://github.com/${path}`;
      } else {
        const ghProject = project.includes('github.com') ? project : `github.com/${project}`;
        ghUrl = `https://${ghProject}/blob/main/${path}`;
      }
      setFileGithubUrl(ghUrl);
    }

    try {
      // First try direct file read
      const params = new URLSearchParams({ path });
      if (project) params.set('project', project);
      const res = await fetch(`${API_BASE}/file?${params}`);
      if (res.ok) {
        const text = await res.text();
        if (text && !text.startsWith('File not found')) {
          setFileContent(text);
          return;
        }
      }

      // Search Oracle for related content (use last part of path or repo name)
      const searchTerm = path.split('/').pop()?.replace('.md', '') || path.split('/').slice(-1)[0] || '';
      const searchRes = await fetch(`${API_BASE}/search?q=${encodeURIComponent(searchTerm)}&limit=1`);
      if (searchRes.ok) {
        const searchData = await searchRes.json();
        if (searchData.results?.[0]) {
          if (searchData.results[0].content) {
            setFileContent(searchData.results[0].content);
          }
          if (searchData.results[0].concepts) {
            setFileConcepts(searchData.results[0].concepts);
          }
          return;
        }
      }

      // Also try searching for the full path/repo name
      if (!fileConcepts.length) {
        const repoName = path.replace(/\//g, ' ');
        const repoSearchRes = await fetch(`${API_BASE}/search?q=${encodeURIComponent(repoName)}&limit=1`);
        if (repoSearchRes.ok) {
          const repoData = await repoSearchRes.json();
          if (repoData.results?.[0]?.concepts) {
            setFileConcepts(repoData.results[0].concepts);
          }
        }
      }

      // Not found locally - content stays null, GitHub URL already set
      setFileContent(null);
    } catch {
      setFileContent('Failed to load file');
    } finally {
      setLoadingFile(false);
    }
  }

  return { expandedFile, fileContent, fileGithubUrl, fileConcepts, fileProject, loadingFile, toggleFilePreview };
}

export type FilePreview = ReturnType<typeof useFilePreview>;

// Render file preview section (shared between main trace and linked traces)
export function FilePreviewItem({ preview, path, project, f }: { preview: FilePreview; path: string; project: string | null; f?: { confidence?: string; matchReason?: string } }) {
  const { expandedFile, fileContent, fileGithubUrl, fileConcepts, fileProject, loadingFile, toggleFilePreview } = preview;
  return (
    <li className="flex flex-col">
      <div
        className={`flex items-center gap-3 flex-wrap cursor-pointer py-2 px-3 -my-2 -mx-3 rounded-md transition-colors duration-200 hover:bg-[rgba(167,139,250,0.1)] ${expandedFile === path ? 'bg-[rgba(167,139,250,0.15)]' : ''}`}
        onClick={() => toggleFilePreview(path, project)}
      >
        <span className="font-mono text-[13px] text-accent break-all transition-colors duration-200 hover:text-text-primary">{path}</span>
        {f?.confidence && (
          <span className="text-[11px] py-0.5 px-2 rounded" style={{ background: 'rgba(34, 197, 94, 0.2)', color: '#4ade80' }}>{f.confidence}</span>
        )}
        {f?.matchReason && (
          <span className="text-xs text-text-muted italic">{f.matchReason}</span>
        )}
      </div>
      {expandedFile === path && (
        <div className="mt-3 bg-[rgba(0,0,0,0.3)] rounded-lg overflow-hidden">
          {loadingFile ? (
            <div className="p-4 text-text-muted italic">Loading...</div>
          ) : (
            <>
              {(fileGithubUrl || project) && (
                <div className="py-2 px-4 flex items-center gap-4 text-text-muted border-t border-white/10">
                  {fileGithubUrl && (
                    <a
                      href={fileGithubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[13px] py-2 px-4 rounded-md no-underline transition-all duration-200"
                      style={{ background: 'rgba(167, 139, 250, 0.2)', color: '#64b5f6' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(167, 139, 250, 0.3)'; e.currentTarget.style.color = '#fff'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'rgba(167, 139, 250, 0.2)'; e.currentTarget.style.color = '#64b5f6'; }}
                    >
                      View on GitHub →
                    </a>
                  )}
                  {(() => {
                    const sourceFile = project
                      ? `${project.includes('github.com') ? '' : 'github.com/'}${project}/${path}`
                      : path;
                    const fInfo = getDocDisplayInfo(sourceFile, project);
                    return fInfo.vaultUrl ? (
                      <a
                        href={fInfo.vaultUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-medium py-0.5 px-2 rounded no-underline transition-all duration-200"
                        style={{ background: 'rgba(52, 211, 153, 0.1)', color: '#34d399' }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(52, 211, 153, 0.2)'; e.currentTarget.style.color = '#6ee7b7'; }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(52, 211, 153, 0.1)'; e.currentTarget.style.color = '#34d399'; }}
                      >
                        🏛️ vault
                      </a>
                    ) : null;
                  })()}
                </div>
              )}
              {fileConcepts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 py-2.5 px-4 border-b border-white/10 bg-[rgba(0,0,0,0.2)]">
                  <span className="text-[11px] text-text-muted mr-1">Related:</span>
                  {fileConcepts.map((c, j) => (
                    <span key={j} className="text-[11px] py-0.5 px-2.5 rounded-xl font-medium" style={{ background: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa' }}>{c}</span>
                  ))}
                </div>
              )}
              {fileContent ? (
                <pre className="p-4 m-0 font-mono text-xs leading-normal text-text-secondary whitespace-pre-wrap break-words max-h-[400px] overflow-y-auto">{fileContent}</pre>
              ) : (
                <div className="py-3 px-4 text-text-muted italic text-[13px]">
                  ⚠️ local file not found
                  {fileProject && (
                    <div className="mt-2 not-italic font-mono text-xs text-accent inline-block py-1 px-2.5 rounded" style={{ background: 'rgba(167, 139, 250, 0.1)' }}>
                      📦 Source: {fileProject}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}
