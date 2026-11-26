import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  FolderGit2,
  Plus,
  Lock,
  Globe,
  FileCode2,
  Share2,
  Trash2,
  FolderPlus,
  History,
  RotateCcw,
  Copy,
  Check,
  ExternalLink,
  Upload,
  Download,
  GitBranch,
  Eye,
  Code2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import GitHubBlobViewer, { formatFileSize } from '../components/GitHubBlobViewer';

interface VaultFile {
  id: string;
  name: string;
  folderId: string | null;
  language: string;
  size: number;
  revision: number;
  updatedAt: string;
}

interface VaultFolder {
  id: string;
  name: string;
  path: string;
}

interface ShareLinkItem {
  id: string;
  token: string;
  permission: string;
  expiresAt: string | null;
}

interface Repository {
  id: string;
  name: string;
  slug: string;
  ownerUsername: string;
  description: string;
  category: string;
  isPublic: boolean;
  files: VaultFile[];
  folders: VaultFolder[];
  shareLinks: ShareLinkItem[];
}

interface FileVersion {
  id: string;
  revision: number;
  commitMessage: string;
  authorName: string;
  contentSnapshot: string;
  createdAt: string;
}

export default function VaultPage() {
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const [repos, setRepos] = useState<Repository[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null);
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoDesc, setNewRepoDesc] = useState('');
  const [newRepoPublic, setNewRepoPublic] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [searchFile, setSearchFile] = useState('');
  const [copiedText, setCopiedText] = useState('');
  const [versionsModal, setVersionsModal] = useState<{ file: VaultFile; versions: FileVersion[] } | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [activeBlob, setActiveBlob] = useState<{
    file: VaultFile;
    content: string;
    totalLines: number;
    startLine: number;
    endLine: number;
    isLargeFile: boolean;
    isImage: boolean;
    imageUrl?: string;
    loading: boolean;
  } | null>(null);

  const loadRepos = async () => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch('/api/repositories', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const d = await res.json();
      setRepos(d.repositories || []);
      if (!selectedRepoId && d.repositories?.length > 0) {
        setSelectedRepoId(d.repositories[0].id);
      }
    }
  };

  useEffect(() => {
    loadRepos();
  }, []);

  const handleCreateRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRepoName.trim()) return;
    const token = await getToken();
    if (!token) return;
    const res = await fetch('/api/repositories', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: newRepoName, description: newRepoDesc, isPublic: newRepoPublic }),
    });
    const d = await res.json();
    if (res.ok) {
      setNewRepoName('');
      setNewRepoDesc('');
      await loadRepos();
      setSelectedRepoId(d.repository.id);
    } else {
      setStatusMsg(d.error || 'Gagal membuat repository.');
    }
  };

  const handleToggleVisibility = async (repo: Repository) => {
    const token = await getToken();
    if (!token) return;
    await fetch(`/api/repositories/${repo.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isPublic: !repo.isPublic }),
    });
    loadRepos();
  };

  const handleDeleteRepo = async (id: string) => {
    const token = await getToken();
    if (!token) return;
    await fetch(`/api/repositories/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (selectedRepoId === id) setSelectedRepoId(null);
    loadRepos();
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepoId || !newFolderName.trim()) return;
    const token = await getToken();
    if (!token) return;
    await fetch(`/api/repositories/${selectedRepoId}/folders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ name: newFolderName }),
    });
    setNewFolderName('');
    loadRepos();
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepoId || !newFileName.trim()) return;
    const token = await getToken();
    if (!token) return;
    const fname = newFileName.includes('.') ? newFileName.trim() : `${newFileName.trim()}.lua`;
    const res = await fetch('/api/files/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: fname,
        repositoryId: selectedRepoId,
        content: `-- ${fname}\nlocal Module = {}\n\nreturn Module\n`,
      }),
    });
    if (res.ok) {
      setNewFileName('');
      loadRepos();
    }
  };

  const handleUploadToRepo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedRepoId) return;
    if (file.size > 50 * 1024 * 1024) {
      setStatusMsg('Ukuran file maksimal 50 MB.');
      return;
    }
    const token = await getToken();
    if (!token) return;
    setStatusMsg(`Mengunggah ${file.name} (${formatFileSize(file.size)})...`);
    const form = new FormData();
    form.append('file', file);
    form.append('repositoryId', selectedRepoId);
    const res = await fetch('/api/files/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(`Berhasil menyimpan ${file.name} (${formatFileSize(file.size)}).`);
      await loadRepos();
      if (d.file) loadFilePreview(d.file, 1);
    } else {
      setStatusMsg(d.error || 'Gagal mengunggah file.');
    }
  };

  const loadFilePreview = async (file: VaultFile, startLine = 1) => {
    const token = await getToken();
    if (!token) return;
    setActiveBlob((prev) => ({
      file,
      content: prev?.file.id === file.id ? prev.content : '',
      totalLines: prev?.file.id === file.id ? prev.totalLines : 0,
      startLine,
      endLine: startLine,
      isLargeFile: prev?.file.id === file.id ? prev.isLargeFile : false,
      isImage: file.language === 'image',
      imageUrl: prev?.file.id === file.id ? prev.imageUrl : undefined,
      loading: true,
    }));

    try {
      const res = await fetch(`/api/files/${file.id}?startLine=${startLine}&limit=400`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Gagal memuat file.');

      let imageUrl: string | undefined;
      if (d.isImage) {
        const rawRes = await fetch(`/api/files/${file.id}/raw`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (rawRes.ok) {
          const blob = await rawRes.blob();
          imageUrl = URL.createObjectURL(blob);
        }
      }

      setActiveBlob({
        file: d.file || file,
        content: d.content || '',
        totalLines: d.totalLines || 0,
        startLine: d.startLine || 1,
        endLine: d.endLine || 0,
        isLargeFile: Boolean(d.isLargeFile),
        isImage: Boolean(d.isImage),
        imageUrl,
        loading: false,
      });
    } catch (err: any) {
      setStatusMsg(err?.message || 'Gagal membuka pratinjau file.');
      setActiveBlob(null);
    }
  };

  const handleAuthorizedRawOrDownload = async (file: VaultFile, download: boolean) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/files/${file.id}/raw${download ? '?download=1' : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setStatusMsg('Gagal mengambil file.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    if (download) {
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleDownloadRepoZip = async (repo: Repository) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/repositories/${repo.id}/zip`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setStatusMsg('Gagal mengunduh arsip ZIP.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${repo.slug}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCreateShareLink = async (repoId: string) => {
    const token = await getToken();
    if (!token) return;
    await fetch(`/api/repositories/${repoId}/share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ permission: 'viewer', expiresInDays: 7 }),
    });
    loadRepos();
  };

  const handleRevokeShare = async (linkId: string) => {
    const token = await getToken();
    if (!token) return;
    await fetch(`/api/share-links/${linkId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    loadRepos();
  };

  const openVersions = async (file: VaultFile) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/files/${file.id}/versions`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const d = await res.json();
      setVersionsModal({ file, versions: d.versions || [] });
    }
  };

  const handleRestoreVersion = async (fileId: string, versionId: string) => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/files/${fileId}/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ versionId }),
    });
    if (res.ok) {
      setStatusMsg('Versi file berhasil dipulihkan.');
      setVersionsModal(null);
      loadRepos();
    }
  };

  const handleCopy = async (txt: string) => {
    await navigator.clipboard.writeText(txt);
    setCopiedText(txt);
    setTimeout(() => setCopiedText(''), 1500);
  };

  const selectedRepo = repos.find((r) => r.id === selectedRepoId) || null;
  const filteredFiles = (selectedRepo?.files || []).filter((f) =>
    f.name.toLowerCase().includes(searchFile.toLowerCase())
  );
  const totalRepoSize = (selectedRepo?.files || []).reduce((acc, f) => acc + (f.size || 0), 0);

  useEffect(() => {
    if (!selectedRepo) {
      setActiveBlob(null);
      return;
    }
    if (selectedRepo.files.length > 0) {
      const readme = selectedRepo.files.find((f) => f.name.toLowerCase().startsWith('readme'));
      loadFilePreview(readme || selectedRepo.files[0], 1);
    } else {
      setActiveBlob(null);
    }
  }, [selectedRepoId]);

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
          <h1 className="font-semibold">Script Vault</h1>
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
        {/* Left: Repo list & create */}
        <div className="space-y-4">
          <form
            onSubmit={handleCreateRepo}
            className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-3"
          >
            <h2 className="text-sm font-semibold">Repository Baru</h2>
            <input
              value={newRepoName}
              onChange={(e) => setNewRepoName(e.target.value)}
              placeholder="Nama repository..."
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-sm outline-none focus:border-cyan-500"
            />
            <input
              value={newRepoDesc}
              onChange={(e) => setNewRepoDesc(e.target.value)}
              placeholder="Deskripsi repository..."
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-sm outline-none focus:border-cyan-500"
            />
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={newRepoPublic}
                onChange={(e) => setNewRepoPublic(e.target.checked)}
              />
              <span>Publikasikan ke halaman Explore</span>
            </label>
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
            >
              <Plus className="w-4 h-4" /> Buat Repository
            </button>
          </form>

          <div className="space-y-2">
            {repos.map((r) => (
              <div
                key={r.id}
                onClick={() => setSelectedRepoId(r.id)}
                className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition ${
                  selectedRepoId === r.id
                    ? 'bg-cyan-500/10 border-cyan-500/40'
                    : 'bg-neutral-50 dark:bg-[#141414] border-neutral-200 dark:border-white/10'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium truncate">
                    <FolderGit2 className="w-4 h-4 text-cyan-500 shrink-0" />
                    <span className="truncate">{r.name}</span>
                  </div>
                  <div className="text-xs text-neutral-500 mt-0.5 font-mono tabular-nums">
                    {r.isPublic ? 'Public' : 'Private'} · {r.files.length} file
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteRepo(r.id);
                  }}
                  className="p-1.5 text-neutral-400 hover:text-red-500"
                  title="Hapus repository"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Repo workspace */}
        <div className="space-y-4">
          {statusMsg && (
            <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-600 dark:text-cyan-300">
              {statusMsg}
            </div>
          )}

          {!selectedRepo ? (
            <div className="p-10 text-center rounded-2xl border border-neutral-200 dark:border-white/10 text-sm text-neutral-500">
              Pilih atau buat repository untuk mulai menyimpan script Luau.
            </div>
          ) : (
            <>
              <div className="p-5 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold">{selectedRepo.name}</h2>
                      <span className="text-xs text-neutral-500 font-mono">
                        · {selectedRepo.isPublic ? 'Public' : 'Private'}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {selectedRepo.description || 'Repository Roblox Luau'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleVisibility(selectedRepo)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-white/10 text-xs hover:bg-neutral-100 dark:hover:bg-white/10"
                    >
                      {selectedRepo.isPublic ? (
                        <>
                          <Globe className="w-3.5 h-3.5 text-emerald-500" /> Ubah ke Private
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" /> Jadikan Public
                        </>
                      )}
                    </button>

                    {selectedRepo.isPublic && (
                      <button
                        type="button"
                        onClick={() => navigate(`/r/${selectedRepo.ownerUsername}/${selectedRepo.slug}`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Halaman Publik
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDownloadRepoZip(selectedRepo)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                    >
                      <Download className="w-3.5 h-3.5" /> Code ZIP
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCreateShareLink(selectedRepo.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-white/10 text-xs hover:bg-neutral-100 dark:hover:bg-white/10"
                    >
                      <Share2 className="w-3.5 h-3.5 text-cyan-500" /> Buat Share Link
                    </button>
                  </div>
                </div>

                {/* Active Share Links */}
                {selectedRepo.shareLinks.length > 0 && (
                  <div className="pt-3 border-t border-neutral-200 dark:border-white/10 space-y-2">
                    <div className="text-xs font-medium text-neutral-500">Link Berbagi Aktif:</div>
                    {selectedRepo.shareLinks.map((sl) => {
                      const url = `${window.location.origin}/share/${sl.token}`;
                      return (
                        <div key={sl.id} className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-[#0a0a0a] p-2 rounded-xl border border-neutral-200 dark:border-white/10">
                          <span className="font-mono truncate">{url}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopy(url)}
                              className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-white/10"
                            >
                              {copiedText === url ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevokeShare(sl.id)}
                              className="px-2 py-1 text-red-500 hover:bg-red-500/10 rounded-lg"
                            >
                              Revoke
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Add Folder / File / Upload */}
              <div className="grid gap-3 sm:grid-cols-2">
                <form onSubmit={handleCreateFile} className="flex gap-2">
                  <input
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="Nama file baru (Main.lua)..."
                    className="flex-1 px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-xs outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium shrink-0"
                  >
                    + File
                  </button>
                </form>

                <div className="flex gap-2">
                  <form onSubmit={handleCreateFolder} className="flex-1 flex gap-2">
                    <input
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder baru..."
                      className="flex-1 px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-xs outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-white/10 text-xs hover:bg-neutral-100 dark:hover:bg-white/10 shrink-0"
                    >
                      <FolderPlus className="w-4 h-4" />
                    </button>
                  </form>
                  <label
                    className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-white/10 text-xs hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer flex items-center gap-1.5 shrink-0"
                    title="Upload file besar (maks 50 MB)"
                  >
                    <Upload className="w-3.5 h-3.5 text-cyan-500" />
                    <span className="hidden sm:inline">Upload (50MB)</span>
                    <input
                      type="file"
                      accept=".lua,.luau,.txt,.md,.json,.js,.ts,.tsx,.html,.css,.xml,.csv,.jpg,.jpeg,.png,.webp"
                      onChange={handleUploadToRepo}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* GitHub-style Repository File Explorer Table */}
              <div className="rounded-xl border border-neutral-200 dark:border-[#30363d] bg-white dark:bg-[#0d1117] overflow-hidden">
                <div className="px-4 py-2.5 bg-neutral-100 dark:bg-[#161b22] border-b border-neutral-200 dark:border-[#30363d] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 font-mono font-medium text-neutral-800 dark:text-neutral-200">
                      <GitBranch className="w-3.5 h-3.5 text-cyan-500" />
                      main
                    </span>
                    <span className="text-neutral-500 font-mono tabular-nums">
                      {selectedRepo.files.length} file · {formatFileSize(totalRepoSize)}
                    </span>
                  </div>
                  <input
                    value={searchFile}
                    onChange={(e) => setSearchFile(e.target.value)}
                    placeholder="Go to file..."
                    className="px-2.5 py-1 rounded-md bg-white dark:bg-[#0d1117] border border-neutral-300 dark:border-[#30363d] text-xs outline-none focus:border-cyan-500"
                  />
                </div>

                {selectedRepo.folders.length > 0 && (
                  <div className="px-4 py-2 border-b border-neutral-200 dark:border-[#21262d] flex flex-wrap gap-3 text-xs text-neutral-500 bg-neutral-50/50 dark:bg-[#0d1117]">
                    {selectedRepo.folders.map((fl) => (
                      <span key={fl.id} className="font-mono text-cyan-600 dark:text-cyan-400">
                        /{fl.name}
                      </span>
                    ))}
                  </div>
                )}

                {filteredFiles.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-6 text-center">
                    Belum ada file di repository ini. Unggah file (hingga 50 MB) atau buat file baru.
                  </p>
                ) : (
                  <div className="divide-y divide-neutral-200 dark:divide-[#21262d]">
                    {filteredFiles.map((f) => {
                      const rawUrl = `${window.location.origin}/api/public/raw/${f.id}`;
                      const isSelected = activeBlob?.file.id === f.id;
                      return (
                        <div
                          key={f.id}
                          className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs transition ${
                            isSelected
                              ? 'bg-cyan-500/10'
                              : 'hover:bg-neutral-50 dark:hover:bg-[#161b22]/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => loadFilePreview(f, 1)}
                            className="flex items-center gap-2.5 text-left hover:text-cyan-500 min-w-0 flex-1"
                          >
                            <FileCode2 className="w-4 h-4 text-cyan-500 shrink-0" />
                            <span className="font-mono font-medium truncate">{f.name}</span>
                            <span className="text-neutral-500 font-mono text-[11px] shrink-0">
                              v{f.revision}
                            </span>
                            <span className="text-neutral-400 font-mono text-[11px] tabular-nums shrink-0">
                              {formatFileSize(f.size)}
                            </span>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => loadFilePreview(f, 1)}
                              className="px-2 py-1 rounded-md border border-neutral-200 dark:border-[#30363d] hover:bg-neutral-100 dark:hover:bg-[#21262d] inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" /> Lihat
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/editor?fileId=${f.id}`)}
                              className="px-2 py-1 rounded-md border border-neutral-200 dark:border-[#30363d] hover:bg-neutral-100 dark:hover:bg-[#21262d] inline-flex items-center gap-1"
                            >
                              <Code2 className="w-3 h-3" /> Edit
                            </button>
                            {selectedRepo.isPublic && (
                              <button
                                type="button"
                                onClick={() => handleCopy(rawUrl)}
                                className="px-2 py-1 rounded-md border border-neutral-200 dark:border-[#30363d] hover:bg-neutral-100 dark:hover:bg-[#21262d]"
                              >
                                {copiedText === rawUrl ? 'Disalin' : 'Raw URL'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openVersions(f)}
                              className="px-2 py-1 rounded-md border border-neutral-200 dark:border-[#30363d] hover:bg-neutral-100 dark:hover:bg-[#21262d] inline-flex items-center gap-1"
                            >
                              <History className="w-3 h-3" /> Versi
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Inline GitHub Blob Preview */}
              {activeBlob && (
                <GitHubBlobViewer
                  fileName={activeBlob.file.name}
                  repoPath={`${selectedRepo.ownerUsername}/${selectedRepo.name}`}
                  language={activeBlob.file.language}
                  size={activeBlob.file.size}
                  revision={activeBlob.file.revision}
                  content={activeBlob.content}
                  totalLines={activeBlob.totalLines}
                  startLine={activeBlob.startLine}
                  endLine={activeBlob.endLine}
                  isLargeFile={activeBlob.isLargeFile}
                  isImage={activeBlob.isImage}
                  imageUrl={activeBlob.imageUrl}
                  loading={activeBlob.loading}
                  onPageChange={(nextStart) => loadFilePreview(activeBlob.file, nextStart)}
                  onOpenRaw={() => handleAuthorizedRawOrDownload(activeBlob.file, false)}
                  onDownload={() => handleAuthorizedRawOrDownload(activeBlob.file, true)}
                  onOpenEditor={() => navigate(`/editor?fileId=${activeBlob.file.id}`)}
                  onOpenVersions={() => openVersions(activeBlob.file)}
                />
              )}
            </>
          )}
        </div>
      </div>

      {/* Version History Modal */}
      {versionsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-white dark:bg-[#161616] border border-neutral-200 dark:border-white/10 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="font-semibold text-sm">Riwayat Versi — {versionsModal.file.name}</h3>
              <button
                type="button"
                onClick={() => setVersionsModal(null)}
                className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              >
                Tutup
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              {versionsModal.versions.map((v) => (
                <div key={v.id} className="p-3 rounded-xl border border-neutral-200 dark:border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-semibold text-cyan-500">v{v.revision}</span>
                      <span className="mx-2">·</span>
                      <span>{v.commitMessage}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(versionsModal.file.id, v.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white"
                    >
                      <RotateCcw className="w-3 h-3" /> Restore
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-neutral-100 dark:bg-[#0a0a0a] text-[11px] font-mono overflow-x-auto max-h-36">
                    {v.contentSnapshot}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
