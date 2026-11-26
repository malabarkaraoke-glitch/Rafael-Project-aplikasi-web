import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Copy, Check, Trash2, Share2, ExternalLink } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface RepoShareSummary {
  id: string;
  name: string;
  slug: string;
  ownerUsername: string;
  isPublic: boolean;
  shareLinks: Array<{
    id: string;
    token: string;
    permission: string;
    expiresAt: string | null;
  }>;
}

export default function SharedProjectsPage() {
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const [repos, setRepos] = useState<RepoShareSummary[]>([]);
  const [copiedId, setCopiedId] = useState('');
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    const token = await getToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/repositories', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setRepos(d.repositories || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRevoke = async (linkId: string) => {
    const token = await getToken();
    if (!token) return;
    await fetch(`/api/share-links/${linkId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    loadData();
  };

  const handleCopy = async (id: string, url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1500);
  };

  const sharedRepos = repos.filter((r) => r.isPublic || r.shareLinks.length > 0);

  return (
    <div className="min-h-screen bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100 flex flex-col">
      <header className="h-14 px-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-semibold">Shared Projects</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          Kembali ke Chat
        </button>
      </header>

      <div className="max-w-4xl w-full mx-auto p-4 space-y-4">
        {loading ? (
          <div className="text-sm text-neutral-500">Memuat daftar proyek yang dibagikan...</div>
        ) : sharedRepos.length === 0 ? (
          <div className="p-8 text-center rounded-2xl border border-neutral-200 dark:border-white/10 space-y-3">
            <Share2 className="w-8 h-8 text-cyan-500 mx-auto" />
            <p className="text-sm text-neutral-500">
              Belum ada repository yang dibagikan atau dipublikasikan.
            </p>
            <button
              type="button"
              onClick={() => navigate('/vault')}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium"
            >
              Kelola di Script Vault
            </button>
          </div>
        ) : (
          sharedRepos.map((repo) => (
            <div
              key={repo.id}
              className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm">{repo.name}</div>
                  <div className="text-xs text-neutral-500">
                    {repo.isPublic ? 'Publik di Explore' : 'Private dengan Share Link'}
                  </div>
                </div>
                {repo.isPublic && (
                  <button
                    type="button"
                    onClick={() => navigate(`/r/${repo.ownerUsername}/${repo.slug}`)}
                    className="inline-flex items-center gap-1 text-xs text-cyan-500 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Buka Link Publik
                  </button>
                )}
              </div>

              {repo.shareLinks.map((sl) => {
                const url = `${window.location.origin}/share/${sl.token}`;
                return (
                  <div
                    key={sl.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono truncate">{url}</div>
                      <div className="text-neutral-500 mt-0.5">
                        Akses: {sl.permission}
                        {sl.expiresAt && ` · Berakhir ${new Date(sl.expiresAt).toLocaleDateString('id-ID')}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(sl.id, url)}
                        className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-white/10"
                      >
                        {copiedId === sl.id ? (
                          <Check className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevoke(sl.id)}
                        className="p-2 rounded-lg text-red-500 hover:bg-red-500/10"
                        title="Cabut link"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
