import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Moon, Sun, Save, Globe, Volume2, Cpu } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export default function SettingsPage() {
  const navigate = useNavigate();
  const { getToken, settings, setSettings, applyTheme, refreshProfile } = useAuth();

  const [displayName, setDisplayName] = useState(settings.displayName || '');
  const [theme, setTheme] = useState<'dark' | 'light'>(settings.theme || 'dark');
  const [webSearchEnabled, setWebSearchEnabled] = useState(settings.webSearchEnabled || false);
  const [ttsEnabled, setTtsEnabled] = useState(settings.ttsEnabled || false);
  const [preferredModel, setPreferredModel] = useState(settings.preferredModel || 'gemini-4-hydrogen');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getToken();
    if (!token) return;
    setSaving(true);
    setStatus('');
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          displayName,
          theme,
          webSearchEnabled,
          ttsEnabled,
          preferredModel,
        }),
      });
      if (res.ok) {
        setSettings({ displayName, theme, webSearchEnabled, ttsEnabled, preferredModel });
        applyTheme(theme);
        await refreshProfile();
        setStatus('Pengaturan berhasil disimpan.');
      } else {
        setStatus('Gagal menyimpan pengaturan.');
      }
    } finally {
      setSaving(false);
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
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-semibold">Settings</h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline"
        >
          Kembali ke Chat
        </button>
      </header>

      <form onSubmit={handleSave} className="max-w-xl w-full mx-auto p-4 space-y-6">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Nama Tampilan
          </label>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Nama developer..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-sm outline-none focus:border-cyan-500"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Tema Tampilan
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setTheme('dark');
                applyTheme('dark');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm font-medium ${
                theme === 'dark'
                  ? 'border-cyan-500 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300'
                  : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#141414]'
              }`}
            >
              <Moon className="w-4 h-4" /> Dark Mode
            </button>
            <button
              type="button"
              onClick={() => {
                setTheme('light');
                applyTheme('light');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm font-medium ${
                theme === 'light'
                  ? 'border-cyan-500 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300'
                  : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#141414]'
              }`}
            >
              <Sun className="w-4 h-4" /> Light Mode
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <Cpu className="w-3.5 h-3.5 text-cyan-500" /> Model AI Default
          </label>
          <select
            value={preferredModel}
            onChange={(e) => setPreferredModel(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 text-sm outline-none focus:border-cyan-500"
          >
            <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Standar Coding &amp; Analisis)</option>
            <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (Hemat Token &amp; Cepat)</option>
            <option value="gemini-4-neon">Gemini 4 Neon (Tugas Interaktif &amp; Kompleks)</option>
            <option value="gemini-4-carbon">Gemini 4 Carbon (Deep Reasoning &amp; Arsitektur)</option>
          </select>
        </div>

        <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-white/10 space-y-4">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div className="flex items-start gap-3">
              <Globe className="w-4 h-4 text-cyan-500 mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium">Web Search Referensi Roblox</div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  Mencari dokumentasi Roblox Luau dan solusi error teknis secara langsung saat chat.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={webSearchEnabled}
              onChange={(e) => setWebSearchEnabled(e.target.checked)}
              className="w-4 h-4 accent-cyan-500 shrink-0"
            />
          </label>

          <div className="border-t border-neutral-200 dark:border-white/10 pt-4">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="flex items-start gap-3">
                <Volume2 className="w-4 h-4 text-cyan-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-medium">Preferensi Text-to-Speech (TTS)</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    Membacakan penjelasan AI dalam Bahasa Indonesia dengan melewati blok kode.
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={ttsEnabled}
                onChange={(e) => setTtsEnabled(e.target.checked)}
                className="w-4 h-4 accent-cyan-500 shrink-0"
              />
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
        </button>

        {status && <p className="text-xs text-cyan-500">{status}</p>}
      </form>
    </div>
  );
}
