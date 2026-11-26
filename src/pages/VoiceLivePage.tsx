import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  Menu,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../contexts/AuthContext';
import { saveStudioSnapshot, subscribeStudioSnapshots, type StudioSnapshotItem } from '../lib/firestoreSync';

interface TranscriptTurn {
  id: string;
  speaker: 'user' | 'assistant';
  text: string;
}

function float32ToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm24ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export default function VoiceLivePage() {
  const navigate = useNavigate();
  const { user, getToken } = useAuth();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [voice, setVoice] = useState('Zephyr');
  const [role, setRole] = useState('general');
  const [muted, setMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [error, setError] = useState('');
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [textInput, setTextInput] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [savedNotes, setSavedNotes] = useState<StudioSnapshotItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mutedRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
  }, [speakerMuted]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeStudioSnapshots(
      user.uid,
      'voice_note',
      (items) => setSavedNotes(items),
      (err) => console.warn('Voice notes subscription warning:', err.message)
    );
    return () => unsub();
  }, [user]);

  const stopPlaybackQueue = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  };

  const cleanupSession = () => {
    stopPlaybackQueue();
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    setMicLevel(0);
    setStatus('idle');
  };

  useEffect(() => {
    return () => cleanupSession();
  }, []);

  const schedulePcmPlayback = (base64: string) => {
    if (speakerMutedRef.current || !outputCtxRef.current) return;
    const ctx = outputCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const pcmFloat = base64Pcm24ToFloat32(base64);
    if (pcmFloat.length === 0) return;

    const buffer = ctx.createBuffer(1, pcmFloat.length, 24000);
    buffer.getChannelData(0).set(pcmFloat);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
  };

  const appendTranscript = (speaker: 'user' | 'assistant', chunkText: string) => {
    const clean = chunkText.trim();
    if (!clean) return;
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text} ${clean}`.replace(/\s+/g, ' '),
        };
        return updated;
      }
      return [...prev, { id: `${speaker}-${Date.now()}`, speaker, text: clean }];
    });
  };

  const startLiveSession = async () => {
    if (status !== 'idle') return;
    setError('');
    setStatus('connecting');

    try {
      const token = await getToken();
      if (!token) throw new Error('Silakan masuk terlebih dahulu.');

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/api/live-ws?token=${encodeURIComponent(token)}&voice=${encodeURIComponent(voice)}&role=${encodeURIComponent(role)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          const channel = ev.inputBuffer.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < channel.length; i += 8) {
            sum += Math.abs(channel[i]);
          }
          const avg = Math.min(1, (sum / (channel.length / 8)) * 5);
          setMicLevel(mutedRef.current ? 0 : avg);

          if (!mutedRef.current && ws.readyState === WebSocket.OPEN) {
            const b64 = float32ToInt16Base64(channel);
            ws.send(JSON.stringify({ audio: b64 }));
          }
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.ready) {
            setStatus('live');
          }
          if (msg.audio) {
            schedulePcmPlayback(msg.audio);
          }
          if (msg.inputTranscript) {
            appendTranscript('user', msg.inputTranscript);
          }
          if (msg.outputTranscript) {
            appendTranscript('assistant', msg.outputTranscript);
          }
          if (msg.interrupted) {
            stopPlaybackQueue();
          }
          if (msg.error) {
            setError(msg.error);
          }
        } catch (err) {
          console.error('Live WS parse error:', err);
        }
      };

      ws.onerror = () => {
        setError('Koneksi WebSocket Live API gagal.');
        cleanupSession();
      };

      ws.onclose = () => {
        cleanupSession();
      };
    } catch (err: any) {
      setError(err?.message || 'Gagal mengakses mikrofon atau memulai sesi suara.');
      cleanupSession();
    }
  };

  const handleSendTextTurn = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = textInput.trim();
    if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text: clean }));
    appendTranscript('user', clean);
    setTextInput('');
  };

  const handleSaveTranscript = async () => {
    if (!user || turns.length === 0) return;
    const summaryText = turns
      .map((t) => `${t.speaker === 'user' ? 'User' : 'NexCode'}: ${t.text}`)
      .join('\n')
      .slice(0, 1950);
    try {
      await saveStudioSnapshot(user, {
        type: 'voice_note',
        title: `Voice Live (${voice}) · ${new Date().toLocaleTimeString('id-ID')}`,
        summary: summaryText,
        model: 'gemini-3.8-live',
        tags: ['voice-live', voice, role],
      });
      setSavedMsg('Transkrip tersimpan ke Firestore');
      setTimeout(() => setSavedMsg(''), 2500);
    } catch (err: any) {
      setError(err?.message || 'Gagal menyimpan transkrip.');
    }
  };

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
            <h1 className="text-sm font-semibold">Voice Live Studio</h1>
            <p className="text-[11px] text-neutral-500 font-mono">gemini-3.8-live · 16kHz/24kHz PCM</p>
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

      <main className="flex-1 max-w-4xl w-full mx-auto p-4 grid gap-4 md:grid-cols-[1fr_280px]">
        <section className="flex flex-col rounded-2xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#121212] overflow-hidden">
          {/* Voice Control Bar */}
          <div className="p-4 border-b border-neutral-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={voice}
                disabled={status !== 'idle'}
                onChange={(e) => setVoice(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1b1b1b] border border-neutral-200 dark:border-white/10 text-xs outline-none"
              >
                {['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'].map((v) => (
                  <option key={v} value={v}>
                    Suara: {v}
                  </option>
                ))}
              </select>

              <select
                value={role}
                disabled={status !== 'idle'}
                onChange={(e) => setRole(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1b1b1b] border border-neutral-200 dark:border-white/10 text-xs outline-none"
              >
                <option value="general">Peran: Partner Bicara &amp; Coding</option>
                <option value="architect">Peran: System Architect</option>
                <option value="auditor">Peran: Security Auditor</option>
                <option value="debugger">Peran: Bug Hunter</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              {status === 'idle' ? (
                <button
                  type="button"
                  onClick={startLiveSession}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
                >
                  <Radio className="w-4 h-4" />
                  Mulai Percakapan Suara
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className={`p-2 rounded-xl border text-xs ${
                      muted
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                        : 'bg-white dark:bg-[#1b1b1b] border-neutral-200 dark:border-white/10'
                    }`}
                    title={muted ? 'Unmute Mic' : 'Mute Mic'}
                  >
                    {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-cyan-500" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeakerMuted((s) => !s)}
                    className={`p-2 rounded-xl border text-xs ${
                      speakerMuted
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                        : 'bg-white dark:bg-[#1b1b1b] border-neutral-200 dark:border-white/10'
                    }`}
                    title={speakerMuted ? 'Unmute Audio' : 'Mute Audio'}
                  >
                    {speakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-cyan-500" />}
                  </button>
                  <button
                    type="button"
                    onClick={cleanupSession}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-medium"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    Akhiri
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Live Mic Signal Bar */}
          <div className="px-4 py-2.5 border-b border-neutral-200 dark:border-white/10 flex items-center gap-3 text-xs">
            <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-500">
              {status === 'live' ? 'TERHUBUNG LIVE' : status === 'connecting' ? 'MENGHUBUNGKAN...' : 'SIAP'}
            </span>
            <div className="flex-1 h-2 rounded-full bg-neutral-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-cyan-500 transition-all duration-75"
                style={{ width: `${Math.round(micLevel * 100)}%` }}
              />
            </div>
            {turns.length > 0 && user && (
              <button
                type="button"
                onClick={handleSaveTranscript}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-500 hover:underline shrink-0"
              >
                {savedMsg ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                <span>{savedMsg || 'Simpan ke Firestore'}</span>
              </button>
            )}
          </div>

          {error && (
            <div className="m-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">
              {error}
            </div>
          )}

          {/* Transcript Thread */}
          <div className="flex-1 p-4 space-y-3 overflow-y-auto min-h-[280px] max-h-[55vh]">
            {turns.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-2 text-neutral-500">
                <Mic className="w-8 h-8 text-cyan-500/60" />
                <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Ngobrol langsung lewat suara tentang apa saja atau bahas script Anda
                </p>
                <p className="text-xs max-w-sm">
                  Tekan &ldquo;Mulai Percakapan Suara&rdquo;, izinkan akses mikrofon, lalu bicara langsung dengan NexCode secara real-time.
                </p>
              </div>
            ) : (
              turns.map((t) => (
                <div
                  key={t.id}
                  className={`flex ${t.speaker === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      t.speaker === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10'
                    }`}
                  >
                    <div className="text-[10px] opacity-70 mb-0.5 font-mono uppercase">
                      {t.speaker === 'user' ? 'Anda' : 'NexCode Live'}
                    </div>
                    {t.text}
                  </div>
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          {/* Optional Text Prompt Injection During Live Voice */}
          <form
            onSubmit={handleSendTextTurn}
            className="p-3 border-t border-neutral-200 dark:border-white/10 flex items-center gap-2"
          >
            <input
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={status !== 'live'}
              placeholder={
                status === 'live'
                  ? 'Kirim pesan teks tambahan ke sesi suara aktif...'
                  : 'Mulai sesi suara terlebih dahulu untuk mengirim teks langsung'
              }
              className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 text-xs outline-none focus:border-cyan-500 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={status !== 'live' || !textInput.trim()}
              className="p-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>

        {/* Saved Voice Notes in Firestore */}
        <aside className="rounded-2xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#121212] p-4 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Catatan Suara (Firestore)
          </h2>
          {savedNotes.length === 0 ? (
            <p className="text-xs text-neutral-500">
              Belum ada transkrip tersimpan. Simpan sesi suara untuk menyinkronkannya ke akun Google Anda.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[60vh] overflow-y-auto">
              {savedNotes.map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-xl bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-white/10 space-y-1"
                >
                  <div className="text-xs font-medium truncate">{n.title}</div>
                  <p className="text-[11px] text-neutral-500 line-clamp-4 whitespace-pre-wrap">
                    {n.summary}
                  </p>
                </div>
              ))}
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}
