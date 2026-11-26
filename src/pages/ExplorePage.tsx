import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, Star, GitFork } from 'lucide-react';

interface PublicRepo {
  id: string;
  name: string;
  slug: string;
  ownerUsername: string;
  description: string;
  category: string;
  starsCount: number;
  forksCount: number;
  updatedAt: string;
}

const CATEGORIES = ['All', 'Systems', 'UI', 'DataStore', 'Combat', 'Economy'];

export default function ExplorePage() {
  const navigate = useNavigate();
  const [repos, setRepos] = useState<PublicRepo[]>([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/public/explore?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`)
        .then((r) => r.json())
        .then((d) => setRepos(d.repositories || []))
        .finally(() => setLoading(false));
    }, 150);
    return () => clearTimeout(timer);
  }, [q, category]);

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
          <h1 className="font-semibold">Explore Repositories</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          Kembali ke Chat
        </button>
      </header>

      <div className="max-w-5xl w-full mx-auto p-4 space-y-5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-neutral-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari repository atau username..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-sm outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#141414] rounded-xl overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition whitespace-nowrap shrink-0 ${
                  category === cat
                    ? 'bg-white dark:bg-[#242424] text-neutral-900 dark:text-white shadow-sm'
                    : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-neutral-100 dark:bg-[#141414] animate-pulse" />
            ))}
          </div>
        ) : repos.length === 0 ? (
          <div className="p-10 text-center rounded-2xl border border-neutral-200 dark:border-white/10 space-y-2">
            <p className="text-sm text-neutral-500">Belum ada repository publik yang cocok.</p>
            <p className="text-xs text-neutral-400">
              Anda dapat mempublikasikan repository Anda sendiri dari menu Script Vault.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {repos.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => navigate(`/r/${r.ownerUsername}/${r.slug}`)}
                className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 hover:border-cyan-500/40 text-left transition space-y-2"
              >
                <div className="font-semibold text-sm text-cyan-600 dark:text-cyan-400 truncate">
                  {r.ownerUsername}/{r.name}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">
                  {r.description || 'Repository script Roblox Luau publik.'}
                </p>
                <div className="flex items-center gap-3 text-xs text-neutral-500 font-mono tabular-nums pt-1">
                  <span>{r.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Star className="w-3.5 h-3.5" /> {r.starsCount}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <GitFork className="w-3.5 h-3.5" /> {r.forksCount}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
