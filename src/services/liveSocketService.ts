import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { Modality, type LiveServerMessage } from '@google/genai';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  CHAT_ROLE_INSTRUCTIONS,
  formatGeminiErrorMessage,
  getGeminiClient,
  LIVE_AUDIO_MODEL,
  NEXCODE_SYSTEM_PROMPT,
} from './geminiClient.ts';

const VALID_VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'];

export function setupLiveWebSocket(server: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/api/live-ws') {
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, request) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const token = reqUrl.searchParams.get('token') || '';
    const voiceParam = reqUrl.searchParams.get('voice') || 'Zephyr';
    const roleParam = reqUrl.searchParams.get('role') || 'general';
    const voiceName = VALID_VOICES.includes(voiceParam) ? voiceParam : 'Zephyr';

    if (!token) {
      clientWs.send(JSON.stringify({ error: 'Token autentikasi diperlukan.' }));
      clientWs.close(4001, 'Unauthorized');
      return;
    }

    try {
      await adminAuth.verifyIdToken(token);
    } catch {
      clientWs.send(JSON.stringify({ error: 'Sesi login tidak valid atau kedaluwarsa.' }));
      clientWs.close(4001, 'Unauthorized');
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      clientWs.send(JSON.stringify({ error: 'AI belum dikonfigurasi. Set GEMINI_API_KEY di panel Secrets.' }));
      clientWs.close(1011, 'AI unconfigured');
      return;
    }

    let session: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
    const roleDirective = CHAT_ROLE_INSTRUCTIONS[roleParam] || CHAT_ROLE_INSTRUCTIONS.general;
    const voiceSystemPrompt = `${NEXCODE_SYSTEM_PROMPT}\n\n${roleDirective}\n\nMODE SUARA REAL-TIME: Jawab secara ringkas, jelas, dan alami seperti percakapan lisan langsung. Jika menyebut kode Luau, jelaskan alur logikanya secara lisan tanpa membacakan simbol tanda baca berlebih.`;

    try {
      session = await ai.live.connect({
        model: LIVE_AUDIO_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: voiceSystemPrompt,
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ ready: true, model: LIVE_AUDIO_MODEL, voice: voiceName }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              clientWs.send(JSON.stringify({ inputTranscript: content.inputTranscription.text }));
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(JSON.stringify({ outputTranscript: content.outputTranscription.text }));
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ turnComplete: true }));
            }
          },
          onerror: (err: any) => {
            console.error('[Gemini Live Session Error]:', err);
            if (clientWs.readyState === WebSocket.OPEN) {
              const formatted = formatGeminiErrorMessage(err, LIVE_AUDIO_MODEL);
              clientWs.send(JSON.stringify({ error: formatted.message }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ closed: true }));
              clientWs.close();
            }
          },
        },
      });
    } catch (err: any) {
      console.error('[Gemini Live Connect Error]:', err);
      const formatted = formatGeminiErrorMessage(err, LIVE_AUDIO_MODEL);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ error: formatted.message }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: String(msg.audio), mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          session.sendRealtimeInput({
            text: String(msg.text).slice(0, 2000),
          });
        }
      } catch (err) {
        console.error('[Live WS Message Parse Error]:', err);
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
      session = null;
    });
  });
}
