import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { ArrowLeft, Save, Download, Copy, Check, FolderGit2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface RepoOption {
  id: string;
  name: string;
}

export default function EditorPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { getToken, settings } = useAuth();

  const routeState = (location.state as { code?: string; name?: string; language?: string } | null) || null;
  const fileId = searchParams.get('fileId');

  const [code, setCode] = useState(
    routeState?.code || '-- NexCode Studio Luau Editor\nlocal Players = game:GetService("Players")\n'
  );
  const [fileName, setFileName] = useState(routeState?.name || 'Main.lua');
  const [language, setLanguage] = useState(routeState?.language || 'lua');
  const [revision, setRevision] = useState(1);
  const [commitMessage, setCommitMessage] = useState('');
  const [status, setStatus] = useState('');
  const [copied, setCopied] = useState(false);
  const [repos, setRepos] = useState<RepoOption[]>([]);
  const [showSaveToRepo, setShowSaveToRepo] = useState(false);
  const [targetRepoId, setTargetRepoId] = useState('');

  useEffect(() => {
    (async () => {
      const token = await getToken();
      if (!token) return;
      const rRes = await fetch('/api/repositories', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (rRes.ok) {
        const rd = await rRes.json();
        setRepos(rd.repositories || []);
        if (rd.repositories?.length > 0) setTargetRepoId(rd.repositories[0].id);
      }

      if (fileId) {
        const res = await fetch(`/api/files/${fileId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const d = await res.json();
          setFileName(d.file.name);
          setLanguage(d.file.language === 'plaintext' ? 'plaintext' : 'lua');
          setRevision(d.file.revision);
          setCode(d.content || '');
        }
      }
    })();
  }, [fileId]);

  const handleSaveExisting = async () => {
    if (!fileId) {
      setShowSaveToRepo(true);
      return;
    }
    const token = await getToken();
    if (!token) return;
    setStatus('Menyimpan...');
    const res = await fetch(`/api/files/${fileId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        content: code,
        expectedRevision: revision,
        commitMessage: commitMessage || 'Update via Monaco Editor',
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setRevision(d.file.revision);
      setCommitMessage('');
      setStatus(`Tersimpan (v${d.file.revision})`);
    } else {
      setStatus(d.error || 'Gagal menyimpan.');
    }
  };

  const handleSaveNewToRepo = async () => {
    if (!targetRepoId || !fileName.trim()) return;
    const token = await getToken();
    if (!token) return;
    setStatus('Menyimpan ke repository...');
    const res = await fetch('/api/files/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: fileName.trim(),
        content: code,
        repositoryId: targetRepoId,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setShowSaveToRepo(false);
      setSearchParams({ fileId: d.file.id });
      setRevision(1);
      setStatus('Tersimpan ke repository!');
    } else {
      setStatus(d.error || 'Gagal menyimpan ke repository.');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.endsWith('.lua') ? fileName : `${fileName}.lua`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-dvh flex flex-col bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100">
      <header className="h-14 px-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Kembali ke Chat"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-mono text-sm truncate">{fileName}</span>
          {fileId && (
            <span className="text-xs text-neutral-500 font-mono hidden sm:inline">v{revision}</span>
          )}
          {status && <span className="text-xs text-cyan-500 truncate hidden md:inline">· {status}</span>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {fileId && (
            <input
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="Pesan commit..."
              className="hidden md:block w-44 px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-xs outline-none"
            />
          )}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="p-2 rounded-xl border border-neutral-200 dark:border-white/10 hover:bg-neutral-100 dark:hover:bg-white/10"
            title="Copy kode"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="p-2 rounded-xl border border-neutral-200 dark:border-white/10 hover:bg-neutral-100 dark:hover:bg-white/10"
            title="Download .lua"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleSaveExisting}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>{fileId ? 'Save Version' : 'Simpan ke Vault'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0">
        <Editor
          height="100%"
          language={language}
          theme={settings.theme === 'light' ? 'light' : 'vs-dark'}
          value={code}
          onChange={(v) => setCode(v ?? '')}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            fontFamily: 'JetBrains Mono, monospace',
            automaticLayout: true,
            wordWrap: 'on',
            folding: true,
          }}
        />
      </div>

      {showSaveToRepo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#161616] border border-neutral-200 dark:border-white/10 p-5 space-y-4">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <FolderGit2 className="w-4 h-4 text-cyan-500" />
              <span>Simpan ke Script Vault</span>
            </div>
            <input
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="Nama file (contoh: GachaSystem.lua)"
              className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-sm outline-none"
            />
            {repos.length === 0 ? (
              <p className="text-xs text-neutral-500">
                Anda belum memiliki repository di Script Vault. Buat repository terlebih dahulu.
              </p>
            ) : (
              <select
                value={targetRepoId}
                onChange={(e) => setTargetRepoId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-white/10 text-sm outline-none"
              >
                {repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveToRepo(false)}
                className="px-3.5 py-2 rounded-xl text-xs border border-neutral-200 dark:border-white/10"
              >
                Batal
              </button>
              {repos.length > 0 ? (
                <button
                  type="button"
                  onClick={handleSaveNewToRepo}
                  className="px-4 py-2 rounded-xl text-xs bg-blue-600 text-white font-medium"
                >
                  Simpan
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/vault')}
                  className="px-4 py-2 rounded-xl text-xs bg-blue-600 text-white font-medium"
                >
                  Buka Vault
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
