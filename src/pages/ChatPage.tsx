import React, { useEffect, useRef, useState } from 'react';
import {
  Menu,
  Plus,
  Send,
  Square,
  Copy,
  Check,
  RotateCcw,
  AlertTriangle,
  Code2,
  Volume2,
  Pause,
  Play,
  FileCode2,
  Image as ImageIcon,
  X,
  ExternalLink,
  FolderKanban,
  Cpu,
  UserCheck,
  Radio,
  Wand2,
  Box,
  Globe,
  Lock,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import CodeBlock from '../components/CodeBlock';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import { useTTS } from '../hooks/useTTS';

interface ProjectOption {
  id: string;
  name: string;
}

interface PendingAttachment {
  file: File;
  isImage: boolean;
  previewUrl?: string;
  base64?: string;
  uploading: boolean;
  error?: string;
}

const EXAMPLE_PROMPTS = [
  'Gas ngobrol santai! Lagi pengin bahas ide apa hari ini?',
  'Buatin sistem DataStoreService save koin & level yang aman dari data loss.',
  'Carikan link dokumentasi resmi Roblox DataStore & contoh validasi server-side.',
];

function renderInlineTextWithLinks(text: string) {
  const tokenRe = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+)/g;
  const pieces = text.split(tokenRe);
  return pieces.map((piece, i) => {
    const mdMatch = piece.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdMatch) {
      return (
        <a
          key={i}
          href={mdMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 text-cyan-600 dark:text-cyan-400 underline underline-offset-2 hover:text-cyan-500 break-words"
        >
          <span>{mdMatch[1]}</span>
          <ExternalLink className="w-3 h-3 inline shrink-0" />
        </a>
      );
    }
    if (/^https?:\/\/[^\s<>()]+$/i.test(piece)) {
      const cleanUrl = piece.replace(/[.,!?;:]+$/, '');
      const trailing = piece.slice(cleanUrl.length);
      return (
        <React.Fragment key={i}>
          <a
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 text-cyan-600 dark:text-cyan-400 underline underline-offset-2 hover:text-cyan-500 break-all"
          >
            <span>{cleanUrl}</span>
            <ExternalLink className="w-3 h-3 inline shrink-0" />
          </a>
          {trailing}
        </React.Fragment>
      );
    }
    return <React.Fragment key={i}>{piece}</React.Fragment>;
  });
}

function getHostname(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, '');
  } catch {
    return urlStr;
  }
}

function SourceIconChip({
  source,
}: {
  source: {
    title: string;
    url?: string;
    file?: string;
    lines?: string;
    sourceType?: 'web' | 'url' | 'rag';
    accessStatus?: 'ok' | 'restricted';
  };
}) {
  const [imgErr, setImgErr] = useState(false);

  if (source.url) {
    const host = getHostname(source.url);
    const faviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`;
    const isRestricted = source.accessStatus === 'restricted';

    return (
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        title={`${source.title} (${source.url})${isRestricted ? ' — Akses web dibatasi pemilik' : ''}`}
        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] transition max-w-[175px] ${
          isRestricted
            ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300'
            : 'bg-white dark:bg-[#0e0e0e] border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-300 hover:border-cyan-500/50 hover:text-cyan-600 dark:hover:text-cyan-400'
        }`}
      >
        {!imgErr ? (
          <img
            src={faviconUrl}
            alt={host}
            onError={() => setImgErr(true)}
            className="w-3.5 h-3.5 rounded-sm shrink-0"
          />
        ) : (
          <Globe className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
        )}
        <span className="truncate">{host}</span>
        {isRestricted ? (
          <Lock className="w-2.5 h-2.5 shrink-0 opacity-80" />
        ) : (
          <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60" />
        )}
      </a>
    );
  }

  return (
    <span
      title={source.title}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#0e0e0e] border border-neutral-200 dark:border-white/10 text-[11px] font-mono text-neutral-600 dark:text-neutral-300 max-w-[175px]"
    >
      <FileCode2 className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
      <span className="truncate">{source.file || source.title}</span>
    </span>
  );
}

function renderFormattedMessage(content: string, styleFirstDiv = false) {
  const parts = content.split(/(```[\w-]*\n[\s\S]*?```)/g);
  let renderedCount = 0;
  return parts.map((part, idx) => {
    const match = part.match(/^```([\w-]*)\n([\s\S]*?)```$/);
    if (match) {
      renderedCount++;
      return <CodeBlock key={idx} language={match[1] || 'lua'} code={match[2]} />;
    }
    if (!part) return null;
    const isFirstDiv = renderedCount === 0;
    renderedCount++;
    return (
      <div
        key={idx}
        className={`whitespace-pre-wrap leading-relaxed${
          styleFirstDiv && isFirstDiv ? " font-['Times_New_Roman',Times,serif] text-left" : ''
        }`}
      >
        {renderInlineTextWithLinks(part)}
      </div>
    );
  });
}

export default function ChatPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<'checking' | 'configured' | 'unconfigured'>('checking');
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const navigate = useNavigate();
  const { getToken, announcement, quota, profile } = useAuth();
  const {
    activeProjectId,
    setActiveProjectId,
    selectedModel,
    setSelectedModel,
    rolePreset,
    setRolePreset,
    messages,
    isStreaming,
    chatError,
    setChatError,
    sendMessage,
    stopGeneration,
  } = useChat();
  const tts = useTTS();

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setAiStatus(d.ai_status === 'configured' ? 'configured' : 'unconfigured'))
      .catch(() => setAiStatus('unconfigured'));
  }, []);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      if (!token) return;
      const res = await fetch('/api/projects', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setProjects(d.projects || []);
      }
    })();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    const allowed = [
      '.lua', '.luau', '.txt', '.md', '.json', '.js', '.ts', '.tsx',
      '.html', '.css', '.xml', '.csv', '.jpg', '.jpeg', '.png', '.webp',
    ];
    if (!allowed.includes(ext)) {
      setChatError('Format file belum didukung. Gunakan .lua, .txt, .md, .json, .js, .ts, .html, .css, .jpg, .png, atau .webp.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setChatError('Ukuran file maksimal 50MB.');
      return;
    }

    const isImage = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
    if (isImage) {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.split(',')[1] || '';
        setAttachment({
          file,
          isImage: true,
          previewUrl: dataUrl,
          base64,
          uploading: false,
        });
      };
      reader.readAsDataURL(file);
    } else {
      setAttachment({ file, isImage: false, uploading: false });
    }
  };

  const uploadTextFileForRag = async (att: PendingAttachment): Promise<string | null> => {
    const token = await getToken();
    if (!token) return null;

    let targetProjId = activeProjectId;
    if (!targetProjId) {
      const pRes = await fetch('/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: 'Chat Uploads', description: 'File yang diunggah dari AI Chat' }),
      });
      if (pRes.ok) {
        const pData = await pRes.json();
        targetProjId = pData.project.id;
        setActiveProjectId(targetProjId);
        setProjects((prev) => [pData.project, ...prev]);
      }
    }

    const form = new FormData();
    form.append('file', att.file);
    if (targetProjId) form.append('projectId', targetProjId);

    const upRes = await fetch('/api/files/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (!upRes.ok) {
      const err = await upRes.json().catch(() => ({}));
      throw new Error(err.error || 'Gagal mengunggah file ke RAG.');
    }
    return targetProjId;
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isStreaming) return;
    if (!input.trim() && !attachment) return;

    const text = input;
    const currentAtt = attachment;

    if (currentAtt && !currentAtt.isImage) {
      setAttachment((prev) => (prev ? { ...prev, uploading: true, error: undefined } : null));
      try {
        const projId = await uploadTextFileForRag(currentAtt);
        const snippet = (await currentAtt.file.text()).slice(0, 6000);
        const combinedPrompt = text.trim()
          ? `${text.trim()}\n\n[File: ${currentAtt.file.name}]\n\`\`\`lua\n${snippet}\n\`\`\``
          : `Tolong analisis file ${currentAtt.file.name} berikut:\n\`\`\`lua\n${snippet}\n\`\`\``;
        setInput('');
        setAttachment(null);
        await sendMessage(combinedPrompt, {
          projectId: projId,
          attachmentName: currentAtt.file.name,
        });
      } catch (err: any) {
        setAttachment((prev) =>
          prev ? { ...prev, uploading: false, error: err?.message || 'Upload gagal.' } : null
        );
      }
      return;
    }

    setInput('');
    setAttachment(null);
    await sendMessage(text, {
      imageBase64: currentAtt?.base64 || null,
      imageMimeType: currentAtt?.file.type || null,
      attachmentName: currentAtt?.file.name || null,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="h-dvh flex flex-col bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Minimal Header */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-4 px-4 border-b border-neutral-200 dark:border-white/10 bg-white/90 dark:bg-[#0a0a0a]/90 backdrop-blur safe-top">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 text-neutral-600 dark:text-neutral-300 min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Buka menu navigasi"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-sm font-semibold tracking-tight whitespace-nowrap">
            NexCode Studio
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {projects.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs">
              <FolderKanban className="w-3.5 h-3.5 text-cyan-500 hidden sm:block" />
              <select
                value={activeProjectId || ''}
                onChange={(e) => setActiveProjectId(e.target.value || null)}
                aria-label="Pilih konteks project RAG"
                className="max-w-[140px] sm:max-w-[200px] truncate bg-neutral-100 dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-cyan-500"
              >
                <option value="">Tanpa Konteks RAG</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </header>

      {/* Banners */}
      {announcement && (
        <div className="bg-cyan-500/10 border-b border-cyan-500/20 px-4 py-2 text-xs text-cyan-700 dark:text-cyan-300 text-center">
          {announcement}
        </div>
      )}

      {aiStatus === 'unconfigured' && (
        <div className="bg-red-500/10 border-b border-red-500/30 px-4 py-2 text-xs text-red-600 dark:text-red-300 flex items-center justify-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>AI belum dikonfigurasi. Set GEMINI_API_KEY di panel Secrets.</span>
        </div>
      )}

      {/* Main Chat Viewport */}
      <main className="flex-1 overflow-y-auto px-4 py-6">
        <div className="max-w-[800px] mx-auto space-y-6">
          {messages.length === 0 ? (
            <div className="pt-8 sm:pt-14 pb-8 text-center space-y-6">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center">
                <Code2 className="w-6 h-6 text-cyan-500" />
              </div>
              <div className="space-y-2 max-w-xl mx-auto">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
                  Ada yang mau dibahas atau dibuat hari ini?
                </h1>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Partner diskusi santai untuk ngobrol apa saja, mencari ide, sekaligus asisten coding &amp; Roblox Luau yang cepat tanggap.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3 text-left">
                {EXAMPLE_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="p-4 rounded-xl bg-neutral-50 dark:bg-[#161616] hover:bg-neutral-100 dark:hover:bg-[#1f1f1f] border border-neutral-200 dark:border-white/10 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed transition"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/voice')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-50 dark:bg-[#161616] hover:bg-neutral-100 dark:hover:bg-[#1f1f1f] border border-neutral-200 dark:border-white/10 text-xs text-neutral-700 dark:text-neutral-300 transition"
                >
                  <Radio className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Voice Live</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/images')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-50 dark:bg-[#161616] hover:bg-neutral-100 dark:hover:bg-[#1f1f1f] border border-neutral-200 dark:border-white/10 text-xs text-neutral-700 dark:text-neutral-300 transition"
                >
                  <Wand2 className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Image Studio</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/studio-3d')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-50 dark:bg-[#161616] hover:bg-neutral-100 dark:hover:bg-[#1f1f1f] border border-neutral-200 dark:border-white/10 text-xs text-neutral-700 dark:text-neutral-300 transition"
                >
                  <Box className="w-3.5 h-3.5 text-cyan-500" />
                  <span>3D Asset Previewer</span>
                </button>
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLastAssistant = !isUser && idx === messages.length - 1;
              const isSpeakingThis = tts.speakingId === (msg.id || String(idx));

              return (
                <div
                  key={msg.id || idx}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}${
                    idx === 0 ? ' border-[#ffffff] bg-[#000000] border-solid' : ''
                  }`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[88%] rounded-2xl px-4 py-3 text-sm ${
                      isUser
                        ? 'bg-blue-600 text-white'
                        : 'bg-neutral-50 dark:bg-[#161616] border border-neutral-200 dark:border-white/10 text-neutral-900 dark:text-neutral-100 w-full'
                    }`}
                  >
                    {isUser ? (
                      <div className="space-y-1">
                        {msg.attachmentName && (
                          <div className="text-[11px] opacity-80 font-mono">
                            Lampiran: {msg.attachmentName}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      </div>
                    ) : msg.content ? (
                      <div className="space-y-3">
                        {renderFormattedMessage(msg.content, idx === 1)}

                        {msg.sourcesJson && msg.sourcesJson.length > 0 && (
                          <div className="pt-2 border-t border-neutral-200/80 dark:border-white/10 flex flex-wrap items-center justify-end gap-1.5">
                            <span className="text-[11px] text-neutral-400 dark:text-neutral-500 mr-0.5">
                              Ditelusuri:
                            </span>
                            {msg.sourcesJson.map((s, sIdx) => (
                              <SourceIconChip key={sIdx} source={s} />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400 text-sm">
                        <span>NexCode sedang berpikir</span>
                        <span className="flex gap-1" aria-hidden="true">
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 dot-1" />
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 dot-2" />
                          <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 dot-3" />
                        </span>
                      </div>
                    )}
                  </div>

                  {!isUser && msg.content && !isStreaming && (
                    <div className="flex flex-wrap items-center gap-3 mt-1.5 px-1 text-xs text-neutral-500 dark:text-neutral-400">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg.id || String(idx), msg.content)}
                        className="flex items-center gap-1 hover:text-neutral-900 dark:hover:text-neutral-200 transition py-1"
                      >
                        {copiedId === (msg.id || String(idx)) ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>

                      {!isSpeakingThis ? (
                        <button
                          type="button"
                          onClick={() => tts.speak(msg.id || String(idx), msg.content)}
                          className="flex items-center gap-1 hover:text-neutral-900 dark:hover:text-neutral-200 transition py-1"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Bacakan</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={tts.isPaused ? tts.resume : tts.pause}
                            className="flex items-center gap-1 text-cyan-500 py-1"
                          >
                            {tts.isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                            <span>{tts.isPaused ? 'Resume' : 'Pause'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={tts.stop}
                            className="flex items-center gap-1 text-red-500 py-1"
                          >
                            <Square className="w-3 h-3 fill-current" />
                            <span>Stop</span>
                          </button>
                        </div>
                      )}

                      {isLastAssistant && (
                        <button
                          type="button"
                          onClick={() => sendMessage('', { isRegenerate: true })}
                          className="flex items-center gap-1 hover:text-neutral-900 dark:hover:text-neutral-200 transition py-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Regenerate</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {chatError && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-300 flex items-center justify-between gap-2">
              <span>{chatError}</span>
              <button type="button" onClick={() => setChatError('')} className="underline shrink-0">
                Tutup
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </main>

      {/* Sticky Bottom Input */}
      <footer className="shrink-0 border-t border-neutral-200 dark:border-white/10 bg-white dark:bg-[#0a0a0a] px-4 pt-2.5 safe-bottom">
        <div className="max-w-[800px] mx-auto space-y-2">
          {attachment && (
            <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-neutral-100 dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                {attachment.isImage && attachment.previewUrl ? (
                  <img
                    src={attachment.previewUrl}
                    alt={attachment.file.name}
                    className="w-9 h-9 rounded-lg object-cover shrink-0"
                  />
                ) : attachment.isImage ? (
                  <ImageIcon className="w-5 h-5 text-cyan-500 shrink-0" />
                ) : (
                  <FileCode2 className="w-5 h-5 text-cyan-500 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-medium truncate">{attachment.file.name}</div>
                  <div className="text-neutral-500 font-mono tabular-nums">
                    {(attachment.file.size / 1024).toFixed(1)} KB
                    {attachment.uploading && ' · Mengunggah ke RAG...'}
                    {attachment.error && ` · ${attachment.error}`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {attachment.error && (
                  <button
                    type="button"
                    onClick={() => handleSubmit()}
                    className="px-2 py-1 rounded-lg bg-cyan-600 text-white text-xs"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
                  aria-label="Hapus lampiran"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".lua,.luau,.txt,.md,.json,.js,.ts,.tsx,.html,.css,.xml,.csv,.jpg,.jpeg,.png,.webp"
            onChange={handleFileSelect}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-1.5 bg-neutral-100 dark:bg-[#161616] border border-neutral-200 dark:border-white/10 rounded-lg px-2 py-1">
              <Cpu className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                disabled={isStreaming}
                aria-label="Pilih model Gemini"
                className="bg-transparent outline-none text-xs text-neutral-800 dark:text-neutral-200"
              >
                <option value="gemini-4-hydrogen" className="dark:bg-[#161616]">Gemini 4 Hydrogen (Standar)</option>
                <option value="gemini-3.1-flash-lite" className="dark:bg-[#161616]">Gemini 3.1 Flash Lite (Cepat)</option>
                <option value="gemini-4-neon" className="dark:bg-[#161616]">Gemini 4 Neon (Interaktif)</option>
                <option value="gemini-4-carbon" className="dark:bg-[#161616]">Gemini 4 Carbon (Reasoning)</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 bg-neutral-100 dark:bg-[#161616] border border-neutral-200 dark:border-white/10 rounded-lg px-2 py-1">
              <UserCheck className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
              <select
                value={rolePreset}
                onChange={(e) => setRolePreset(e.target.value)}
                disabled={isStreaming}
                aria-label="Pilih peran asisten"
                className="bg-transparent outline-none text-xs text-neutral-800 dark:text-neutral-200"
              >
                <option value="general" className="dark:bg-[#161616]">Peran: Partner Bicara &amp; Coding</option>
                <option value="architect" className="dark:bg-[#161616]">Peran: System Architect</option>
                <option value="auditor" className="dark:bg-[#161616]">Peran: Security Auditor</option>
                <option value="debugger" className="dark:bg-[#161616]">Peran: Root-Cause Debugger</option>
              </select>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 bg-neutral-50 dark:bg-[#161616] border border-neutral-200 dark:border-white/10 rounded-2xl p-1.5"
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2.5 rounded-xl text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-white/10 transition shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
              title="Lampirkan file (.lua, .txt, .jpg, .png)"
              aria-label="Lampirkan file"
            >
              <Plus className="w-5 h-5" />
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ajak ngobrol apa saja, tanya ide, atau tempel script di sini..."
              className="flex-1 bg-transparent resize-none outline-none text-sm text-neutral-900 dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 py-2.5 max-h-36"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={stopGeneration}
                className="p-2.5 rounded-xl bg-red-500/15 text-red-500 hover:bg-red-500/25 transition shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="Stop generation"
                aria-label="Hentikan AI"
              >
                <Square className="w-5 h-5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={(!input.trim() && !attachment) || attachment?.uploading}
                className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white transition shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="Kirim pesan"
                aria-label="Kirim pesan"
              >
                <Send className="w-5 h-5" />
              </button>
            )}
          </form>

          {quota && (
            <div className="flex items-center justify-between text-[11px] text-neutral-500 px-1 font-mono tabular-nums">
              {quota.isUnlimited || profile?.role === 'owner' ? (
                <>
                  <span>
                    Pemakaian hari ini: {quota.dailyRequestsUsed} req ·{' '}
                    {quota.dailyTokensUsed.toLocaleString('id-ID')} token
                  </span>
                  <span className="text-cyan-500 font-medium">Owner · Unlimited</span>
                </>
              ) : (
                <>
                  <span>
                    Kuota hari ini: {quota.dailyRequestsUsed}/{quota.dailyRequestLimit} req ·{' '}
                    {quota.dailyTokensUsed.toLocaleString('id-ID')}/{quota.dailyTokenLimit.toLocaleString('id-ID')} token
                  </span>
                  <span className="capitalize">{quota.planId}</span>
                </>
              )}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
