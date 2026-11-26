import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, Trash2, Pencil, Check, MessageSquare, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';

interface ChatItem {
  id: string;
  title: string;
  updatedAt: string;
}

export default function HistoryPage() {
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const { loadChat } = useChat();
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const fetchChats = async (search = '') => {
    const token = await getToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/chats?q=${encodeURIComponent(search)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setChats(data.chats || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => fetchChats(query), 150);
    return () => clearTimeout(timer);
  }, [query]);

  const handleOpen = async (chatId: string) => {
    await loadChat(chatId);
    navigate('/');
  };

  const handleDelete = async (id: string) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/chats/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setChats((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleRename = async (id: string) => {
    if (!editTitle.trim()) return;
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/chats/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ title: editTitle }),
    });
    if (res.ok) {
      setChats((prev) => prev.map((c) => (c.id === id ? { ...c, title: editTitle } : c)));
      setEditingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100 flex flex-col">
      <header className="h-14 px-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Kembali ke Chat"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-semibold">Riwayat Percakapan</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline px-2 py-1"
        >
          Kembali
        </button>
      </header>

      <div className="max-w-3xl w-full mx-auto p-4 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-neutral-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul percakapan..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#161616] border border-neutral-200 dark:border-white/10 text-sm outline-none focus:border-cyan-500"
          />
        </div>

        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-neutral-100 dark:bg-[#161616] animate-pulse" />
            ))}
          </div>
        ) : chats.length === 0 ? (
          <div className="p-8 text-center rounded-2xl border border-neutral-200 dark:border-white/10 space-y-3">
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Belum ada percakapan tersimpan.
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
            >
              Mulai Chat Baru
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {chats.map((chat) => (
              <div
                key={chat.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-neutral-50 dark:bg-[#161616] border border-neutral-200 dark:border-white/10"
              >
                {editingId === chat.id ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="flex-1 bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-white/20 rounded-lg px-3 py-1.5 text-sm outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRename(chat.id)}
                      className="p-2 text-emerald-500 hover:bg-emerald-500/10 rounded-lg"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-2 text-neutral-400 hover:bg-white/10 rounded-lg"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOpen(chat.id)}
                    className="flex-1 flex items-center gap-3 text-left min-w-0 py-1"
                  >
                    <MessageSquare className="w-4 h-4 text-cyan-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{chat.title}</div>
                      <div className="text-xs text-neutral-500 font-mono tabular-nums mt-0.5">
                        {new Date(chat.updatedAt).toLocaleString('id-ID')}
                      </div>
                    </div>
                  </button>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(chat.id);
                      setEditTitle(chat.title);
                    }}
                    className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-white/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
                    title="Ubah judul"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(chat.id)}
                    className="p-2 rounded-lg text-neutral-500 hover:text-red-500 hover:bg-red-500/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
                    title="Hapus chat"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
