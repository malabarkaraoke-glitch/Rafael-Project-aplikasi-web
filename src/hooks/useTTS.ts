import { useEffect, useRef, useState } from 'react';

export function useTTS() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const cancelledRef = useRef(false);

  const stop = () => {
    cancelledRef.current = true;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
    setIsPaused(false);
  };

  useEffect(() => {
    return () => stop();
  }, []);

  const pause = () => {
    if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      setIsPaused(true);
    }
  };

  const resume = () => {
    if ('speechSynthesis' in window && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
    }
  };

  const speak = async (id: string, rawText: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    stop();
    cancelledRef.current = false;
    setSpeakingId(id);
    setIsPaused(false);

    // Strip code blocks so TTS reads prose naturally without reading raw code syntax
    const proseOnly = rawText
      .replace(/```[\s\S]*?```/g, ' Kode script terlampir di layar. ')
      .replace(/`([^`]+)`/g, '$1')
      .trim();

    const sentences = proseOnly
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const voices = window.speechSynthesis.getVoices();
    const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id')) || null;

    for (const sentence of sentences) {
      if (cancelledRef.current) break;

      await new Promise<void>((resolve) => {
        const utter = new SpeechSynthesisUtterance(sentence);
        utter.rate = 0.9;
        utter.pitch = 1.0;
        if (idVoice) {
          utter.voice = idVoice;
          utter.lang = idVoice.lang;
        } else {
          utter.lang = 'id-ID';
        }
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      });

      if (cancelledRef.current) break;
      await new Promise((r) => setTimeout(r, 650));
    }

    if (!cancelledRef.current) {
      setSpeakingId(null);
      setIsPaused(false);
    }
  };

  return { speakingId, isPaused, speak, pause, resume, stop };
}
