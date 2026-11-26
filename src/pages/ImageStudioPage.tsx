import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  Download,
  Globe,
  ImagePlus,
  Loader2,
  Menu,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../contexts/AuthContext';
import {
  deleteStudioSnapshot,
  saveStudioSnapshot,
  subscribeStudioSnapshots,
  type StudioSnapshotItem,
} from '../lib/firestoreSync';

const ROBLOX_ASSET_PRESETS = [
  {
    label: 'Gamepass Badge',
    prompt: 'Glossy stylized Roblox VIP golden crown gamepass icon, dark midnight backdrop, crisp vector lighting, centered emblem',
  },
  {
    label: 'UI Sword Icon',
    prompt: 'Vibrant isometric glowing cyber katana inventory icon for Roblox RPG, clean dark slate background, high contrast',
  },
  {
    label: 'Map Concept Art',
    prompt: 'Floating sky island obby hub in stylized Roblox aesthetic, neon crystal portals, warm sunset clouds, wide environment concept art',
  },
];

export default function ImageStudioPage() {
  const navigate = useNavigate();
  const { user, getToken } = useAuth();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState<'gemini-nano-banana-2.1' | 'gemini-3.1-flash-lite-image'>(
    'gemini-nano-banana-2.1'
  );
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [imageSize, setImageSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [useSearchGrounding, setUseSearchGrounding] = useState(false);

  const [sourceImage, setSourceImage] = useState<{ base64: string; mimeType: string; dataUrl: string; name: string } | null>(null);
  const [generatedImages, setGeneratedImages] = useState<string[]>([]);
  const [modelNotes, setModelNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [savedPrompts, setSavedPrompts] = useState<StudioSnapshotItem[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeStudioSnapshots(
      user.uid,
      'image_prompt',
      (items) => setSavedPrompts(items),
      (err) => console.warn('Image prompts sync warning:', err.message)
    );
    return () => unsub();
  }, [user]);

  const handleUploadSource = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Gunakan file gambar PNG, JPEG, atau WebP.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setSourceImage({ base64, mimeType: file.type, dataUrl, name: file.name });
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const handleUseGeneratedForEdit = (dataUrl: string) => {
    const [meta, base64] = dataUrl.split(',');
    const mimeMatch = meta?.match(/data:(.*?);base64/);
    setSourceImage({
      base64: base64 || '',
      mimeType: mimeMatch?.[1] || 'image/png',
      dataUrl,
      name: 'hasil-edit.png',
    });
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;
    setError('');
    setModelNotes('');
    setLoading(true);

    try {
      const token = await getToken();
      if (!token) throw new Error('Silakan masuk terlebih dahulu.');

      const res = await fetch('/api/images/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: prompt.trim(),
          model,
          aspectRatio,
          imageSize,
          useSearchGrounding: model === 'gemini-nano-banana-2.1' && useSearchGrounding,
          sourceImageBase64: sourceImage?.base64 || null,
          sourceImageMimeType: sourceImage?.mimeType || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghasilkan gambar.');
      }
      setGeneratedImages(data.images || []);
      setModelNotes(data.text || '');
    } catch (err: any) {
      setError(err?.message || 'Gagal memproses gambar.');
    } finally {
      setLoading(false);
    }
  };

  const handleSavePromptToFirestore = async () => {
    if (!user || !prompt.trim()) return;
    try {
      await saveStudioSnapshot(user, {
        type: 'image_prompt',
        title: prompt.trim().slice(0, 80),
        summary: `${model} · Rasio ${aspectRatio}${model === 'gemini-nano-banana-2.1' ? ` · ${imageSize}` : ''}${sourceImage ? ' · Mode Edit' : ''}`,
        model,
        tags: ['image-studio', aspectRatio],
        metadata: {
          aspectRatio,
          imageSize,
          isEdit: Boolean(sourceImage),
        },
      });
      setSavedNotice('Tersimpan');
      setTimeout(() => setSavedNotice(''), 2000);
    } catch (err: any) {
      setError(err?.message || 'Gagal menyimpan ke Firestore.');
    }
  };

  const ratios =
    model === 'gemini-nano-banana-2.1'
      ? ['1:1', '16:9', '9:16', '4:3', '3:4', '4:1', '1:4']
      : ['1:1', '16:9', '9:16', '4:3', '3:4'];

  return (
    <div className="min-h-screen bg-white dark:bg-[#0a0a0a] text-neutral-900 dark:text-neutral-100 flex flex-col">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <header className="h-14 px-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="p-2 -ml-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-white/10 min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-sm font-semibold">Image & Asset Studio</h1>
            <p className="text-[11px] text-neutral-500 font-mono">gemini-nano-banana-2.1 &amp; Flash Image</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Chat
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 grid gap-6 lg:grid-cols-[380px_1fr]">
        {/* Left Controls */}
        <section className="space-y-4">
          <form
            onSubmit={handleGenerate}
            className="p-4 rounded-2xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#121212] space-y-4"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-500">Model Gambar</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-xs outline-none focus:border-cyan-500"
              >
                <option value="gemini-nano-banana-2.1">Nano Banana 2.1 (1K/2K/4K + Search)</option>
                <option value="gemini-3.1-flash-lite-image">Flash Lite Image (Cepat &amp; Standar)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-500">Rasio Aspek</label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-xs outline-none"
                >
                  {ratios.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-500">Resolusi</label>
                <select
                  value={imageSize}
                  disabled={model !== 'gemini-nano-banana-2.1'}
                  onChange={(e) => setImageSize(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-xs outline-none disabled:opacity-40"
                >
                  <option value="1K">1K</option>
                  <option value="2K">2K</option>
                  <option value="4K">4K</option>
                </select>
              </div>
            </div>

            {model === 'gemini-nano-banana-2.1' && (
              <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
                  <Globe className="w-3.5 h-3.5 text-cyan-500" />
                  Grounding Google Web &amp; Image Search
                </span>
                <input
                  type="checkbox"
                  checked={useSearchGrounding}
                  onChange={(e) => setUseSearchGrounding(e.target.checked)}
                  className="accent-cyan-500"
                />
              </label>
            )}

            {/* Source Image Upload for Editing */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-neutral-500">Gambar Referensi (Mode Edit)</span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs text-cyan-500 hover:underline"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  Unggah Gambar
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadSource}
                className="hidden"
              />
              {sourceImage && (
                <div className="relative rounded-xl overflow-hidden border border-cyan-500/40 bg-black/20 p-2 flex items-center gap-3">
                  <img
                    src={sourceImage.dataUrl}
                    alt={sourceImage.name}
                    className="w-14 h-14 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="font-medium truncate">{sourceImage.name}</div>
                    <div className="text-[11px] text-cyan-400">Mode Edit Aktif</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSourceImage(null)}
                    className="p-1.5 rounded-lg hover:bg-white/10"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-500">
                {sourceImage ? 'Instruksi Edit Gambar' : 'Prompt Pembuatan Gambar'}
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  sourceImage
                    ? 'Contoh: Tambahkan aura biru elektrik dan ubah latar menjadi malam neon...'
                    : 'Contoh: Ikon pedang api Roblox bergaya low-poly glowing untuk shop GUI...'
                }
                className="w-full p-3 rounded-xl bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-xs outline-none focus:border-cyan-500 resize-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ROBLOX_ASSET_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPrompt(p.prompt)}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-[11px] hover:border-cyan-500/50"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={loading || !prompt.trim()}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{loading ? 'Memproses...' : sourceImage ? 'Edit Gambar' : 'Buat Gambar'}</span>
              </button>
              {user && (
                <button
                  type="button"
                  disabled={!prompt.trim()}
                  onClick={handleSavePromptToFirestore}
                  className="p-2.5 rounded-xl border border-neutral-200 dark:border-white/10 hover:bg-white dark:hover:bg-white/10 disabled:opacity-40"
                  title="Simpan prompt ke Firestore"
                >
                  {savedNotice ? <Check className="w-4 h-4 text-emerald-500" /> : <BookmarkPlus className="w-4 h-4 text-cyan-500" />}
                </button>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
                {error}
              </div>
            )}
          </form>

          {/* Saved Prompts in Firestore */}
          <div className="p-4 rounded-2xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#121212] space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Riwayat Prompt (Firestore)
            </h2>
            {savedPrompts.length === 0 ? (
              <p className="text-xs text-neutral-500">Simpan prompt favorit Anda agar tersinkron di semua perangkat.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {savedPrompts.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 flex items-start justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setPrompt(item.title)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-xs font-medium truncate">{item.title}</div>
                      <div className="text-[11px] text-neutral-500 truncate">{item.summary}</div>
                    </button>
                    {user && (
                      <button
                        type="button"
                        onClick={() => deleteStudioSnapshot(user.uid, item.id)}
                        className="p-1 text-neutral-500 hover:text-red-400"
                        title="Hapus"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Canvas Preview */}
        <section className="rounded-2xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#121212] p-5 flex flex-col justify-center min-h-[420px]">
          {generatedImages.length === 0 ? (
            <div className="text-center space-y-2 text-neutral-500 max-w-md mx-auto">
              <Wand2 className="w-9 h-9 mx-auto text-cyan-500/70" />
              <div className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                Hasil Gambar &amp; Edit akan tampil di sini
              </div>
              <p className="text-xs">
                Gunakan Nano Banana 2.1 untuk ikon UI Roblox, thumbnail game, badge gamepass, atau edit gambar yang sudah ada dengan prompt teks.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {generatedImages.map((imgUrl, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl overflow-hidden border border-neutral-200 dark:border-white/10 bg-black/30 flex flex-col"
                  >
                    <img src={imgUrl} alt={`Generated ${idx + 1}`} className="w-full h-auto object-contain max-h-[460px]" />
                    <div className="p-2.5 flex items-center justify-between gap-2 bg-white dark:bg-[#171717] border-t border-neutral-200 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => handleUseGeneratedForEdit(imgUrl)}
                        className="inline-flex items-center gap-1.5 text-xs text-cyan-500 hover:underline"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        Edit Gambar Ini
                      </button>
                      <a
                        href={imgUrl}
                        download={`nexcode-asset-${Date.now()}.png`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:text-cyan-400"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh
                      </a>
                    </div>
                  </div>
                ))}
              </div>
              {modelNotes && (
                <div className="p-3 rounded-xl bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-xs text-neutral-400 whitespace-pre-wrap">
                  {modelNotes}
                </div>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
