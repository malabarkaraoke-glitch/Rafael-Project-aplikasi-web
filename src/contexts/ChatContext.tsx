import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';

export interface ChatSource {
  title: string;
  url?: string;
  file?: string;
  lines?: string;
  sourceType?: 'web' | 'url' | 'rag';
  accessStatus?: 'ok' | 'restricted';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sourcesJson?: ChatSource[] | null;
  attachmentName?: string | null;
}

interface SendOptions {
  isRegenerate?: boolean;
  projectId?: string | null;
  imageBase64?: string | null;
  imageMimeType?: string | null;
  attachmentName?: string | null;
  model?: string;
  rolePreset?: string;
}

interface ChatContextValue {
  activeChatId: string | null;
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  selectedModel: string;
  setSelectedModel: (model: string) => void;
  rolePreset: string;
  setRolePreset: (role: string) => void;
  messages: ChatMessage[];
  isStreaming: boolean;
  chatError: string;
  setChatError: (err: string) => void;
  startNewChat: () => void;
  loadChat: (chatId: string) => Promise<void>;
  sendMessage: (text: string, options?: SendOptions) => Promise<void>;
  stopGeneration: () => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { getToken, refreshProfile, settings } = useAuth();
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [selectedModel, setSelectedModelState] = useState<string>(settings.preferredModel || 'gemini-4-hydrogen');
  const [rolePreset, setRolePreset] = useState<string>('general');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [chatError, setChatError] = useState('');
  const abortControllerRef = useRef<AbortController | null>(null);
  const manualModelOverrideRef = useRef(false);

  useEffect(() => {
    if (!manualModelOverrideRef.current && settings.preferredModel) {
      setSelectedModelState(settings.preferredModel);
    }
  }, [settings.preferredModel]);

  const setSelectedModel = (nextModel: string) => {
    manualModelOverrideRef.current = true;
    setSelectedModelState(nextModel);
  };

  const startNewChat = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setActiveChatId(null);
    setMessages([]);
    setChatError('');
    setIsStreaming(false);
  };

  const loadChat = async (chatId: string) => {
    const token = await getToken();
    if (!token) return;
    setChatError('');
    try {
      const res = await fetch(`/api/chats/${chatId}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memuat percakapan.');
      setActiveChatId(chatId);
      if (data.chat?.projectId) setActiveProjectId(data.chat.projectId);
      setMessages(data.messages || []);
    } catch (err: any) {
      setChatError(err?.message || 'Gagal memuat percakapan.');
    }
  };

  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  };

  const sendMessage = async (text: string, options: SendOptions = {}) => {
    if (isStreaming) return;
    const token = await getToken();
    if (!token) return;

    const trimmed = text.trim();
    const { isRegenerate = false, projectId, imageBase64, imageMimeType, attachmentName, model, rolePreset: roleArg } = options;
    if (!trimmed && !isRegenerate && !imageBase64) return;

    setChatError('');
    setIsStreaming(true);

    const userDisplayContent = trimmed || (attachmentName ? `[Lampiran: ${attachmentName}]` : '[Gambar]');
    if (!isRegenerate) {
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', content: userDisplayContent, attachmentName },
        { id: `a-${Date.now()}`, role: 'assistant', content: '' },
      ]);
    } else {
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: '' },
      ]);
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          chatId: activeChatId,
          message: trimmed,
          isRegenerate,
          projectId: projectId !== undefined ? projectId : activeProjectId,
          imageBase64,
          imageMimeType,
          attachmentName,
          model: model || selectedModel,
          rolePreset: roleArg || rolePreset,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Gagal terhubung ke AI.');
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('Stream tidak tersedia.');

      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const rawEvent of events) {
          const lines = rawEvent.split('\n');
          let eventType = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event: ')) eventType = line.slice(7).trim();
            if (line.startsWith('data: ')) dataStr = line.slice(6);
          }
          if (!dataStr) continue;
          const parsed = JSON.parse(dataStr);

          if (eventType === 'meta') {
            if (parsed.chatId) setActiveChatId(parsed.chatId);
            if (parsed.sources?.length) {
              setMessages((prev) => {
                const updated = [...prev];
                const lastIdx = updated.length - 1;
                if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
                  updated[lastIdx] = { ...updated[lastIdx], sourcesJson: parsed.sources };
                }
                return updated;
              });
            }
          } else if (eventType === 'chunk' && parsed.text) {
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
                updated[lastIdx] = {
                  ...updated[lastIdx],
                  content: updated[lastIdx].content + parsed.text,
                };
              }
              return updated;
            });
          } else if (eventType === 'done') {
            if (parsed.chatId) setActiveChatId(parsed.chatId);
            if (parsed.sources?.length) {
              setMessages((prev) => {
                const updated = [...prev];
                const lastIdx = updated.length - 1;
                if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
                  updated[lastIdx] = { ...updated[lastIdx], sourcesJson: parsed.sources };
                }
                return updated;
              });
            }
          } else if (eventType === 'error') {
            setChatError(parsed.error || 'Terjadi kesalahan saat streaming AI.');
          }
        }
      }
      refreshProfile();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setChatError(err?.message || 'Gagal memproses pesan.');
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === 'assistant' && !last.content) {
            return prev.slice(0, -1);
          }
          return prev;
        });
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  return (
    <ChatContext.Provider
      value={{
        activeChatId,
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
        startNewChat,
        loadChat,
        sendMessage,
        stopGeneration,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
