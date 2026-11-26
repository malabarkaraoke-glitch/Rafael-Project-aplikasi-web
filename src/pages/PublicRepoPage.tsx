import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Star, GitFork, Download, Copy, Check, FileCode2, GitBranch } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import GitHubBlobViewer, { formatFileSize } from '../components/GitHubBlobViewer';

interface RepoFile {
  id: string;
  name: string;
  language: string;
  size: number;
  revision: number;
  content: string;
  totalLines?: number;
  isLargeFile?: boolean;
}

interface RepoDetail {
  id: string;
  name: string;
  slug: string;
  ownerUsername: string;
  description: string;
  starsCount: number;
  forksCount: number;
  updatedAt: string;
}

export default function PublicRepoPage() {
  const navigate = useNavigate();
  const { username, slug, token } = useParams();
  const { user, getToken } = useAuth();

  const [repo, setRepo] = useState<RepoDetail | null>(null);
  const [files, setFiles] = useState<RepoFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<RepoFile | null>(null);
  const [pageStartLine, setPageStartLine] = useState(1);
  const [pageEndLine, setPageEndLine] = useState(400);
  const [pageContent, setPageContent] = useState('');
  const [loadingPage, setLoadingPage] = useState(false);
  const [error, setError] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const selectFileFromRepo = (f: RepoFile) => {
    setSelectedFile(f);
    const lines = f.content ? f.content.split('\n') : [];
    setPageStartLine(1);
    setPageEndLine(lines.length);
    setPageContent(f.content || '');
  };

  useEffect(() => {
    const endpoint = token
      ? `/api/shared/token/${token}`
      : `/api/public/repositories/${username}/${slug}`;

    fetch(endpoint)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Repository tidak ditemukan.');
        setRepo(d.repository);
        setFiles(d.files || []);
        if (d.files?.length > 0) {
          const readme = d.files.find((f: RepoFile) => f.name.toLowerCase().startsWith('readme'));
          selectFileFromRepo(readme || d.files[0]);
        }
      })
      .catch((err) => setError(err.message));
  }, [username, slug, token]);

  const handlePageChange = async (nextStartLine: number) => {
    if (!selectedFile || token) return;
    setLoadingPage(true);
    try {
      const res = await fetch(`/api/public/files/${selectedFile.id}?startLine=${nextStartLine}&limit=400`);
      if (res.ok) {
        const d = await res.json();
        setPageStartLine(d.startLine || nextStartLine);
        setPageEndLine(d.endLine || nextStartLine);
        setPageContent(d.content || '');
      }
    } finally {
      setLoadingPage(false);
    }
  };

  const handleStar = async () => {
    if (!repo || !user) return navigate('/login');
    const authTok = await getToken();
    if (!authTok) return;
    const res = await fetch(`/api/repositories/${repo.id}/star`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authTok}` },
    });
    if (res.ok) {
      const d = await res.json();
      setRepo((prev) =>
        prev ? { ...prev, starsCount: prev.starsCount + (d.starred ? 1 : -1) } : null
      );
    }
  };

  const handleFork = async () => {
    if (!repo || !user) return navigate('/login');
    const authTok = await getToken();
    if (!authTok) return;
    const res = await fetch(`/api/repositories/${repo.id}/fork`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authTok}` },
    });
    if (res.ok) {
      navigate('/vault');
    }
  };

  const totalSize = files.reduce((acc, f) => acc + (f.size || 0), 0);

  return (
    <div className="min-h-screen bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100 flex flex-col">
      <header className="h-14 px-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-semibold truncate">
            {repo ? `${repo.ownerUsername}/${repo.name}` : 'Public Repository'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline shrink-0"
        >
          Kembali
        </button>
      </header>

      <div className="max-w-6xl w-full mx-auto p-4 space-y-5">
        {error ? (
          <div className="p-6 rounded-2xl border border-red-500/30 bg-red-500/10 text-sm text-red-500">
            {error}
          </div>
        ) : repo ? (
          <>
            <div className="p-5 rounded-xl bg-neutral-50 dark:bg-[#161b22] border border-neutral-200 dark:border-[#30363d] flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-semibold">{repo.name}</h1>
                  <span className="px-2 py-0.5 rounded-md border border-neutral-300 dark:border-[#30363d] text-[11px] font-mono text-neutral-500">
                    Public
                  </span>
                </div>
                <p className="text-xs text-neutral-500 mt-1">
                  {repo.description || 'Repository Roblox Luau'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleStar}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-[#30363d] hover:bg-neutral-100 dark:hover:bg-[#21262d] font-mono tabular-nums"
                >
                  <Star className="w-3.5 h-3.5 text-amber-500" /> {repo.starsCount}
                </button>
                <button
                  type="button"
                  onClick={handleFork}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-[#30363d] hover:bg-neutral-100 dark:hover:bg-[#21262d] font-mono tabular-nums"
                >
                  <GitFork className="w-3.5 h-3.5" /> Fork ({repo.forksCount})
                </button>
                {!token && (
                  <a
                    href={`/api/public/repositories/${repo.id}/zip`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                  >
                    <Download className="w-3.5 h-3.5" /> Code ZIP
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(window.location.href);
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 1500);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-[#30363d]"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy Link</span>
                </button>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
              <div className="rounded-xl border border-neutral-200 dark:border-[#30363d] bg-white dark:bg-[#0d1117] overflow-hidden h-fit">
                <div className="px-3.5 py-2.5 bg-neutral-100 dark:bg-[#161b22] border-b border-neutral-200 dark:border-[#30363d] flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium">
                    <GitBranch className="w-3.5 h-3.5 text-cyan-500" />
                    main
                  </span>
                  <span className="text-neutral-500 font-mono tabular-nums">
                    {files.length} file · {formatFileSize(totalSize)}
                  </span>
                </div>
                <div className="p-2 space-y-1">
                  {files.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => selectFileFromRepo(f)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left ${
                        selectedFile?.id === f.id
                          ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 font-medium'
                          : 'hover:bg-neutral-100 dark:hover:bg-[#161b22]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileCode2 className="w-4 h-4 shrink-0" />
                        <span className="font-mono truncate">{f.name}</span>
                      </span>
                      <span className="text-[11px] font-mono text-neutral-500 shrink-0 tabular-nums">
                        {formatFileSize(f.size)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                {selectedFile ? (
                  <GitHubBlobViewer
                    fileName={selectedFile.name}
                    repoPath={`${repo.ownerUsername}/${repo.name}`}
                    language={selectedFile.language}
                    size={selectedFile.size}
                    revision={selectedFile.revision}
                    content={pageContent}
                    totalLines={selectedFile.totalLines || (pageContent ? pageContent.split('\n').length : 0)}
                    startLine={pageStartLine}
                    endLine={pageEndLine}
                    isLargeFile={Boolean(selectedFile.isLargeFile)}
                    isImage={selectedFile.language === 'image'}
                    imageUrl={!token ? `/api/public/raw/${selectedFile.id}` : undefined}
                    loading={loadingPage}
                    onPageChange={!token ? handlePageChange : undefined}
                    onOpenRaw={
                      !token
                        ? () => window.open(`/api/public/raw/${selectedFile.id}`, '_blank', 'noopener,noreferrer')
                        : undefined
                    }
                    onDownload={
                      !token
                        ? () => {
                            const a = document.createElement('a');
                            a.href = `/api/public/raw/${selectedFile.id}?download=1`;
                            a.download = selectedFile.name;
                            a.click();
                          }
                        : undefined
                    }
                  />
                ) : (
                  <div className="p-8 text-center rounded-xl border border-neutral-200 dark:border-[#30363d] text-sm text-neutral-500">
                    Tidak ada file untuk ditampilkan.
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="text-sm text-neutral-500">Memuat repository...</div>
        )}
      </div>
    </div>
  );
}
