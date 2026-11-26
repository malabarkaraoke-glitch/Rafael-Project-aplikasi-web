import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  FolderKanban,
  Plus,
  Upload,
  RefreshCw,
  Sparkles,
  Trash2,
  Code2,
  FileCode2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';

interface ProjectFile {
  id: string;
  name: string;
  size: number;
  language: string;
  indexingJob?: { status: string; errorMessage?: string | null } | null;
}

interface Project {
  id: string;
  name: string;
  description: string;
  summary: string;
  files: ProjectFile[];
}

interface ProjectSymbol {
  id: string;
  fileName: string;
  symbolName: string;
  symbolType: string;
  line: number;
}

export default function ProjectsPage() {
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const { setActiveProjectId } = useChat();

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [symbols, setSymbols] = useState<ProjectSymbol[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [feedback, setFeedback] = useState('');

  const loadProjects = async () => {
    const token = await getToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/projects', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setProjects(d.projects || []);
        if (!selectedId && d.projects?.length > 0) {
          setSelectedId(d.projects[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const loadProjectSymbols = async (projectId: string) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/projects/${projectId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const d = await res.json();
      setSymbols(d.symbols || []);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  useEffect(() => {
    if (selectedId) loadProjectSymbols(selectedId);
  }, [selectedId]);

  // Poll indexing status if any file is waiting/processing/indexing
  useEffect(() => {
    const hasActiveJob = projects.some((p) =>
      p.files.some((f) => ['waiting', 'processing', 'indexing'].includes(f.indexingJob?.status || ''))
    );
    if (!hasActiveJob) return;
    const timer = setInterval(loadProjects, 3000);
    return () => clearInterval(timer);
  }, [projects]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const token = await getToken();
    if (!token) return;
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name, description }),
    });
    if (res.ok) {
      const d = await res.json();
      setProjects((prev) => [d.project, ...prev]);
      setSelectedId(d.project.id);
      setName('');
      setDescription('');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedId) return;
    const token = await getToken();
    if (!token) return;

    setUploading(true);
    setFeedback('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('projectId', selectedId);
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengunggah file.');
      setFeedback(`File "${file.name}" diunggah dan mulai diindeks ke RAG.`);
      await loadProjects();
      await loadProjectSymbols(selectedId);
    } catch (err: any) {
      setFeedback(err?.message || 'Gagal upload.');
    } finally {
      setUploading(false);
    }
  };

  const handleRetryIndex = async (fileId: string) => {
    const token = await getToken();
    if (!token) return;
    await fetch(`/api/files/${fileId}/index`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    loadProjects();
  };

  const handleAnalyze = async () => {
    if (!selectedId) return;
    const token = await getToken();
    if (!token) return;
    setAnalyzing(true);
    setFeedback('');
    try {
      const res = await fetch('/api/ai/analyze-project', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ projectId: selectedId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Gagal menganalisis project.');
      setProjects((prev) =>
        prev.map((p) => (p.id === selectedId ? { ...p, summary: d.summary } : p))
      );
    } catch (err: any) {
      setFeedback(err?.message || 'Gagal menganalisis project.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDeleteProject = async (id: string) => {
    const token = await getToken();
    if (!token) return;
    await fetch(`/api/projects/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const selectedProject = projects.find((p) => p.id === selectedId) || null;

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
          <h1 className="font-semibold">My Projects &amp; RAG Intelligence</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          Kembali ke Chat
        </button>
      </header>

      <div className="max-w-6xl w-full mx-auto p-4 grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* Left: Create & Select Project */}
        <div className="space-y-4">
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3"
          >
            <h2 className="text-sm font-semibold">Buat Project RAG Baru</h2>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama project (mis: AnimeSimulator)"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-sm outline-none focus:border-cyan-500"
            />
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Deskripsi singkat (opsional)"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-sm outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
            >
              <Plus className="w-4 h-4" /> Buat Project
            </button>
          </form>

          <div className="space-y-2">
            {loading ? (
              <div className="text-xs text-neutral-500">Memuat project...</div>
            ) : projects.length === 0 ? (
              <div className="text-xs text-neutral-500 p-4 rounded-xl border border-neutral-200 dark:border-white/10">
                Belum ada project. Buat project pertama untuk mengindeks script Luau besar.
              </div>
            ) : (
              projects.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 p-3 rounded-xl border cursor-pointer transition ${
                    selectedId === p.id
                      ? 'bg-cyan-500/10 border-cyan-500/40'
                      : 'bg-neutral-50 dark:bg-[#141414] border-neutral-200 dark:border-white/10'
                  }`}
                  onClick={() => setSelectedId(p.id)}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium truncate">
                      <FolderKanban className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span className="truncate">{p.name}</span>
                    </div>
                    <div className="text-xs text-neutral-500 font-mono tabular-nums mt-0.5">
                      {p.files.length} file terlampir
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteProject(p.id);
                    }}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-red-500"
                    title="Hapus project"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Project Files, RAG Indexing, Symbols, Analysis */}
        <div className="space-y-5">
          {!selectedProject ? (
            <div className="p-10 text-center rounded-2xl border border-neutral-200 dark:border-white/10 text-sm text-neutral-500">
              Pilih atau buat project di sebelah kiri untuk mengelola file dan RAG indexing.
            </div>
          ) : (
            <>
              <div className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">{selectedProject.name}</h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {selectedProject.description || 'Workspace indexing script Roblox Luau'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap">
                    <Upload className="w-4 h-4" />
                    <span>{uploading ? 'Mengunggah...' : 'Upload .lua / .txt'}</span>
                    <input
                      type="file"
                      accept=".lua,.txt,.jpg,.jpeg,.png"
                      onChange={handleUpload}
                      disabled={uploading}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleAnalyze}
                    disabled={analyzing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-300 dark:border-white/15 hover:bg-neutral-100 dark:hover:bg-white/10 text-xs font-medium whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4 text-cyan-500" />
                    <span>{analyzing ? 'Menganalisis...' : 'Analisis Project'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveProjectId(selectedProject.id);
                      navigate('/');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium whitespace-nowrap"
                  >
                    Tanya AI dengan Konteks Ini
                  </button>
                </div>
              </div>

              {feedback && (
                <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-600 dark:text-cyan-300">
                  {feedback}
                </div>
              )}

              {/* Files & Indexing Status */}
              <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3">
                <h3 className="text-sm font-semibold">File &amp; Status Indexing RAG</h3>
                {selectedProject.files.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    Belum ada file. Unggah file `.lua` atau `.txt` untuk dipecah menjadi chunk dan vektor embedding.
                  </p>
                ) : (
                  <div className="divide-y divide-neutral-200 dark:divide-white/10">
                    {selectedProject.files.map((f) => {
                      const st = f.indexingJob?.status || 'completed';
                      return (
                        <div key={f.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileCode2 className="w-4 h-4 text-cyan-500 shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium truncate">{f.name}</div>
                              <div className="text-neutral-500 font-mono tabular-nums">
                                {(f.size / 1024).toFixed(1)} KB · Status: {st}
                                {f.indexingJob?.errorMessage && ` (${f.indexingJob.errorMessage})`}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => navigate(`/editor?fileId=${f.id}`)}
                              className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-white/10 hover:bg-neutral-200/50 dark:hover:bg-white/10 flex items-center gap-1"
                            >
                              <Code2 className="w-3.5 h-3.5" /> Editor
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRetryIndex(f.id)}
                              className="p-1.5 rounded-lg border border-neutral-200 dark:border-white/10 hover:bg-neutral-200/50 dark:hover:bg-white/10"
                              title="Re-index RAG"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Project Symbols */}
              {symbols.length > 0 && (
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3">
                  <h3 className="text-sm font-semibold">Indeks Fungsi &amp; Simbol Luau</h3>
                  <div className="max-h-56 overflow-y-auto divide-y divide-neutral-200 dark:divide-white/10 text-xs font-mono">
                    {symbols.map((s) => (
                      <div key={s.id} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="text-cyan-600 dark:text-cyan-400 truncate">{s.symbolName}</span>
                        <span className="text-neutral-500 tabular-nums shrink-0">
                          {s.fileName}:{s.line} · {s.symbolType}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* AI Project Summary */}
              {selectedProject.summary && (
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-2">
                  <h3 className="text-sm font-semibold">Ringkasan Arsitektur AI</h3>
                  <div className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap leading-relaxed">
                    {selectedProject.summary}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
