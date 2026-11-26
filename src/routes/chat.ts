import express from 'express';
import { and, desc, eq, ilike } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { aiUsage, chats, messages, userSettings } from '../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import {
  CARBON_CHAT_MODEL,
  CHAT_ROLE_INSTRUCTIONS,
  DEFAULT_CHAT_MODEL,
  formatGeminiErrorMessage,
  getGeminiClient,
  getThinkingConfigForModel,
  isTransientGeminiError,
  LITE_CHAT_MODEL,
  NEON_CHAT_MODEL,
  NEXCODE_SYSTEM_PROMPT,
  VALID_CHAT_MODELS,
} from '../services/geminiClient.ts';
import { checkUserQuota, estimateCostUsd } from '../services/quotaService.ts';
import { searchRagContext } from '../services/ragService.ts';
import { searchWebAndUrls } from '../services/webSearchService.ts';

const router = express.Router();

router.get('/chats', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const q = String(req.query.q || '').trim();

    const rows = q
      ? await db
          .select()
          .from(chats)
          .where(and(eq(chats.userUid, uid), ilike(chats.title, `%${q}%`)))
          .orderBy(desc(chats.updatedAt))
          .limit(100)
      : await db
          .select()
          .from(chats)
          .where(eq(chats.userUid, uid))
          .orderBy(desc(chats.updatedAt))
          .limit(100);

    res.json({ chats: rows });
  } catch (error) {
    console.error('[GET /api/chats]:', error);
    res.status(500).json({ error: 'Gagal mengambil daftar riwayat chat.' });
  }
});

router.post('/chats', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const title = String(req.body?.title || 'New Chat').trim().slice(0, 100) || 'New Chat';
    const projectId = req.body?.projectId || null;

    const [created] = await db
      .insert(chats)
      .values({ userUid: uid, title, projectId })
      .returning();

    res.status(201).json({ chat: created });
  } catch (error) {
    console.error('[POST /api/chats]:', error);
    res.status(500).json({ error: 'Gagal membuat percakapan baru.' });
  }
});

router.patch('/chats/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const title = String(req.body?.title || '').trim().slice(0, 100);
    if (!title) return res.status(400).json({ error: 'Judul tidak boleh kosong.' });

    const [updated] = await db
      .update(chats)
      .set({ title, updatedAt: new Date() })
      .where(and(eq(chats.id, req.params.id), eq(chats.userUid, uid)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Chat tidak ditemukan.' });
    res.json({ chat: updated });
  } catch (error) {
    console.error('[PATCH /api/chats/:id]:', error);
    res.status(500).json({ error: 'Gagal mengubah judul chat.' });
  }
});

router.delete('/chats/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    await db.delete(chats).where(and(eq(chats.id, req.params.id), eq(chats.userUid, uid)));
    res.json({ success: true });
  } catch (error) {
    console.error('[DELETE /api/chats/:id]:', error);
    res.status(500).json({ error: 'Gagal menghapus chat.' });
  }
});

router.get('/chats/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const [chat] = await db
      .select()
      .from(chats)
      .where(and(eq(chats.id, req.params.id), eq(chats.userUid, uid)))
      .limit(1);

    if (!chat) return res.status(404).json({ error: 'Percakapan tidak ditemukan.' });

    const msgs = await db
      .select()
      .from(messages)
      .where(eq(messages.chatId, chat.id))
      .orderBy(messages.createdAt);

    res.json({ chat, messages: msgs });
  } catch (error) {
    console.error('[GET /api/chats/:id/messages]:', error);
    res.status(500).json({ error: 'Gagal memuat pesan percakapan.' });
  }
});

router.get('/ai/quota', requireAuth, async (req: AuthRequest, res) => {
  try {
    const quota = await checkUserQuota(req.user!.uid);
    res.json({ quota });
  } catch (error) {
    res.status(500).json({ error: 'Gagal mengecek kuota AI.' });
  }
});

router.get('/ai/usage', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiUsage)
      .where(eq(aiUsage.userUid, req.user!.uid))
      .orderBy(desc(aiUsage.createdAt))
      .limit(30);
    res.json({ usage: rows });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memuat riwayat penggunaan AI.' });
  }
});

router.post('/chat', requireAuth, async (req: AuthRequest, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'AI belum dikonfigurasi. Set GEMINI_API_KEY di panel Secrets.',
      code: 'AI_UNCONFIGURED',
    });
  }

  const uid = req.user!.uid;
  const {
    chatId,
    message,
    isRegenerate = false,
    projectId = null,
    imageBase64 = null,
    imageMimeType = null,
    attachmentName = null,
    model = null,
    rolePreset = 'general',
  } = req.body || {};

  const cleanMessage = String(message || '').trim();
  if (!cleanMessage && !isRegenerate && !imageBase64) {
    return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
  }
  if (cleanMessage.length > 25000) {
    return res.status(400).json({ error: 'Pesan melebihi batas 25.000 karakter.' });
  }

  let chosenModel = DEFAULT_CHAT_MODEL;

  try {
    // 1. Validate Quota BEFORE calling Gemini
    const quota = await checkUserQuota(uid);
    if (!quota.allowed) {
      return res.status(429).json({ error: quota.reason || 'Kuota AI habis.' });
    }

    // 2. Resolve or Create Chat
    let activeChatId: string = chatId;
    if (!activeChatId) {
      const autoTitle =
        (cleanMessage || attachmentName || 'New Chat').slice(0, 50) +
        (cleanMessage.length > 50 ? '...' : '');
      const [created] = await db
        .insert(chats)
        .values({ userUid: uid, title: autoTitle, projectId: projectId || null })
        .returning();
      activeChatId = created.id;
    } else {
      const [existing] = await db
        .select()
        .from(chats)
        .where(and(eq(chats.id, activeChatId), eq(chats.userUid, uid)))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Percakapan tidak ditemukan.' });
      }
      if (existing.title === 'New Chat' && cleanMessage) {
        const autoTitle = cleanMessage.slice(0, 50) + (cleanMessage.length > 50 ? '...' : '');
        await db
          .update(chats)
          .set({ title: autoTitle, projectId: projectId ?? existing.projectId, updatedAt: new Date() })
          .where(eq(chats.id, activeChatId));
      }
    }

    // 3. Save user message BEFORE calling AI (unless regenerating)
    if (!isRegenerate) {
      await db.insert(messages).values({
        chatId: activeChatId,
        role: 'user',
        content: cleanMessage || (attachmentName ? `[Lampiran: ${attachmentName}]` : '[Gambar]'),
        attachmentName: attachmentName || null,
      });
    }

    // 4. Load last 10 messages for context window
    const recentDesc = await db
      .select()
      .from(messages)
      .where(eq(messages.chatId, activeChatId))
      .orderBy(desc(messages.createdAt))
      .limit(10);
    const orderedHistory = recentDesc.reverse();

    // 5. Optional RAG Search & Web Search (parallel + fast timeout, skipped for casual chat)
    const [settingsRow] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userUid, uid))
      .limit(1);

    const requestedModel = String(model || settingsRow?.preferredModel || DEFAULT_CHAT_MODEL);
    chosenModel = (VALID_CHAT_MODELS as readonly string[]).includes(requestedModel)
      ? requestedModel
      : requestedModel === LITE_CHAT_MODEL || requestedModel === NEON_CHAT_MODEL || requestedModel === CARBON_CHAT_MODEL
        ? requestedModel
        : DEFAULT_CHAT_MODEL;

    // 6. Setup SSE headers immediately so stream opens without waiting on optional lookups
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, payload: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      }
    };

    let clientAborted = false;
    req.on('close', () => {
      clientAborted = true;
    });

    const sources: Array<{
      title: string;
      url?: string;
      file?: string;
      lines?: string;
      sourceType?: 'web' | 'url' | 'rag';
      accessStatus?: 'ok' | 'restricted';
    }> = [];
    const seenSourceKeys = new Set<string>();
    const addSource = (src: {
      title: string;
      url?: string;
      file?: string;
      lines?: string;
      sourceType?: 'web' | 'url' | 'rag';
      accessStatus?: 'ok' | 'restricted';
    }) => {
      const key = src.url || `${src.file || ''}:${src.lines || ''}:${src.title}`;
      if (seenSourceKeys.has(key)) return;
      seenSourceKeys.add(key);
      sources.push(src);
    };

    let augmentedContext = '';

    const prevUserTurn = [...orderedHistory]
      .reverse()
      .find((m, i) => i > 0 && m.role === 'user')?.content;

    const urlMatches = cleanMessage.match(/https?:\/\/[^\s<>"')]+/gi) || [];
    const prevUrlMatches =
      cleanMessage.length < 40 && prevUserTurn ? prevUserTurn.match(/https?:\/\/[^\s<>"')]+/gi) || [] : [];
    const urlsInPrompt = Array.from(new Set([...urlMatches, ...prevUrlMatches])).slice(0, 5);

    const hasRecentCodeOrFileContext = orderedHistory.some((m) =>
      /```|\[File:|\[Lampiran:|\.lua|\.txt|\.md|\.json|script|repo|vault/i.test(m.content)
    );

    const isRobloxContext =
      Boolean(projectId) ||
      hasRecentCodeOrFileContext ||
      /roblox|luau|lua|datastore|remoteevent|modulescript|starterplayer|replicatedstorage|localscript/i.test(
        cleanMessage
      );

    const looksLikeTechOrCodeQuery =
      cleanMessage.length > 0 &&
      (isRobloxContext ||
        /script|module|error|bug|code|kode|fungsi|function|gui|server|client|api|fix|buatkan|file|simpan|repo|baris|cek|lanjut/i.test(
          cleanMessage
        ));

    const needsWebOrLinkSearch =
      cleanMessage.length > 0 &&
      (Boolean(settingsRow?.webSearchEnabled) ||
        urlsInPrompt.length > 0 ||
        /\b(cari(kan|in)?|nyari|temukan|link|url|web(site)?|situs|download|unduh|referensi|rekomendasi|tutorial|berita|harga|terbaru|resmi|masuk ke|buka(kan)?|cek web|cek situs)\b/i.test(
          cleanMessage
        ));

    if (cleanMessage && (looksLikeTechOrCodeQuery || needsWebOrLinkSearch)) {
      const withTimeout = <T>(p: Promise<T>, fallback: T, ms = 3500): Promise<T> =>
        Promise.race([p, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

      const expandedQuery =
        cleanMessage.length < 32 && prevUserTurn
          ? `${prevUserTurn.slice(0, 220)} ${cleanMessage}`
          : cleanMessage;

      const ragPromise = looksLikeTechOrCodeQuery
        ? withTimeout(
            searchRagContext(uid, expandedQuery, projectId || null, 4).catch(() => []),
            [] as Awaited<ReturnType<typeof searchRagContext>>,
            2500
          )
        : Promise.resolve([] as Awaited<ReturnType<typeof searchRagContext>>);

      const webPromise = needsWebOrLinkSearch
        ? withTimeout(
            searchWebAndUrls(expandedQuery, urlsInPrompt, isRobloxContext).catch(() => ({
              provider: 'none',
              results: [],
              urlNotes: '',
            })),
            { provider: 'none', results: [], urlNotes: '' },
            3800
          )
        : Promise.resolve({
            provider: 'none',
            results: [] as Awaited<ReturnType<typeof searchWebAndUrls>>['results'],
            urlNotes: '',
          });

      const [ragChunks, webRes] = await Promise.all([ragPromise, webPromise]);

      if (ragChunks.length > 0) {
        augmentedContext += '\n\n[KONTEKS SCRIPT DARI RAG PROJECT PENGGUNA]\n';
        for (const chunk of ragChunks) {
          augmentedContext += `\n--- File: ${chunk.fileName} (Baris ${chunk.startLine}-${chunk.endLine}) ---\n${chunk.content}\n`;
          addSource({
            title: `${chunk.fileName} (Baris ${chunk.startLine}-${chunk.endLine})`,
            file: chunk.fileName,
            lines: `${chunk.startLine}-${chunk.endLine}`,
            sourceType: 'rag',
          });
        }
      }

      if (webRes.results.length > 0 || webRes.urlNotes) {
        augmentedContext += '\n\n[HASIL PENELUSURAN WEB & LINK]\n';
        if (webRes.urlNotes) {
          augmentedContext += `${webRes.urlNotes}\n`;
        }
        for (const r of webRes.results) {
          const accessLabel = r.accessStatus === 'restricted' ? ' [AKSES DIBATASI PEMILIK WEB]' : '';
          augmentedContext += `\n- ${r.title} (${r.url})${accessLabel}: ${r.content.slice(0, 320)}\n`;
          addSource({
            title: r.title,
            url: r.url,
            sourceType: r.sourceType || 'web',
            accessStatus: r.accessStatus || 'ok',
          });
        }
        augmentedContext +=
          '\nInstruksi link: Jika user meminta link/referensi, cantumkan link asli di atas dalam format Markdown [Judul](https://...) agar langsung bisa diklik. Jika ada web yang aksesnya dibatasi pemiliknya, sampaikan dengan jujur.\n';
      }
    }

    // Build Gemini contents payload
    const contents: any[] = orderedHistory.map((m, idx) => {
      const isLastUser = idx === orderedHistory.length - 1 && m.role === 'user';
      const parts: any[] = [];
      if (isLastUser && imageBase64 && imageMimeType) {
        parts.push({
          inlineData: {
            mimeType: String(imageMimeType),
            data: String(imageBase64),
          },
        });
      }
      const textBody = isLastUser && augmentedContext ? `${m.content}${augmentedContext}` : m.content;
      parts.push({ text: textBody });
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const roleDirective = CHAT_ROLE_INSTRUCTIONS[String(rolePreset)] || CHAT_ROLE_INSTRUCTIONS.general;
    const combinedSystemInstruction = `${NEXCODE_SYSTEM_PROMPT}\n\n${roleDirective}`;

    sendEvent('meta', { chatId: activeChatId, sources, model: chosenModel });

    let fullText = '';
    let activeModel = chosenModel;

    const streamTools: any[] | undefined =
      needsWebOrLinkSearch
        ? [{ googleSearch: {} }, ...(urlsInPrompt.length > 0 ? [{ urlContext: {} }] : [])]
        : undefined;

    const attempts: Array<{ model: string; delayMs: number; useTools: boolean }> = [
      { model: chosenModel, delayMs: 0, useTools: Boolean(streamTools) },
      { model: chosenModel, delayMs: 600, useTools: false },
    ];
    if (chosenModel !== LITE_CHAT_MODEL) {
      attempts.push({ model: LITE_CHAT_MODEL, delayMs: 300, useTools: false });
    }

    let lastStreamError: any = null;
    for (let i = 0; i < attempts.length; i++) {
      if (clientAborted) break;
      const attempt = attempts[i];
      if (attempt.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
        if (clientAborted) break;
      }

      activeModel = attempt.model;
      const attemptThinkingCfg = getThinkingConfigForModel(activeModel, cleanMessage, String(rolePreset));

      try {
        const stream = await ai.models.generateContentStream({
          model: activeModel,
          contents,
          config: {
            systemInstruction: combinedSystemInstruction,
            ...(attemptThinkingCfg || {}),
            ...(attempt.useTools && streamTools ? { tools: streamTools } : {}),
          },
        });

        if (activeModel !== chosenModel) {
          sendEvent('meta', { chatId: activeChatId, sources, model: activeModel });
        }

        for await (const chunk of stream) {
          if (clientAborted) break;
          const candidate: any = chunk.candidates?.[0];
          const groundingChunks = candidate?.groundingMetadata?.groundingChunks || [];
          for (const gc of groundingChunks) {
            if (gc?.web?.uri) {
              let fallbackHost = gc.web.uri;
              try {
                fallbackHost = new URL(gc.web.uri).hostname;
              } catch {
                // ignore
              }
              addSource({
                title: String(gc.web.title || fallbackHost),
                url: String(gc.web.uri),
                sourceType: 'web',
                accessStatus: 'ok',
              });
            }
          }
          const urlMeta = candidate?.urlContextMetadata?.urlMetadata || [];
          for (const um of urlMeta) {
            if (um?.retrievedUrl) {
              let host = um.retrievedUrl;
              try {
                host = new URL(um.retrievedUrl).hostname;
              } catch {
                // ignore
              }
              const ok = String(um.urlRetrievalStatus || '').includes('SUCCESS');
              addSource({
                title: host,
                url: String(um.retrievedUrl),
                sourceType: 'url',
                accessStatus: ok ? 'ok' : 'restricted',
              });
            }
          }

          const text = chunk.text;
          if (text) {
            fullText += text;
            sendEvent('chunk', { text });
          }
        }
        lastStreamError = null;
        break;
      } catch (attemptErr: any) {
        lastStreamError = attemptErr;
        const canRetryWithoutTools = attempt.useTools && fullText.length === 0;
        if (
          fullText.length > 0 ||
          (!canRetryWithoutTools && !isTransientGeminiError(attemptErr)) ||
          i === attempts.length - 1
        ) {
          throw attemptErr;
        }
        console.warn(`[POST /api/chat] Stream attempt failed on ${activeModel}, retrying/falling back...`);
      }
    }

    if (lastStreamError) {
      throw lastStreamError;
    }

    // 7. Persist AI reply & usage AFTER streaming completes
    if (fullText.trim().length > 0) {
      const approxIn = Math.ceil(JSON.stringify(contents).length / 4);
      const approxOut = Math.ceil(fullText.length / 4);

      await db.insert(messages).values({
        chatId: activeChatId,
        role: 'assistant',
        content: fullText,
        sourcesJson: sources.length > 0 ? sources : null,
        tokensInput: approxIn,
        tokensOutput: approxOut,
      });

      await db
        .update(chats)
        .set({ updatedAt: new Date() })
        .where(eq(chats.id, activeChatId));

      await db.insert(aiUsage).values({
        userUid: uid,
        model: activeModel,
        requestCount: 1,
        inputTokens: approxIn,
        outputTokens: approxOut,
        estimatedCostUsd: estimateCostUsd(activeModel, approxIn, approxOut),
      });
    }

    if (!clientAborted) {
      sendEvent('done', { chatId: activeChatId, model: activeModel, sources });
      res.end();
    }
  } catch (error: any) {
    console.error('[POST /api/chat Error]:', error);
    const formatted = formatGeminiErrorMessage(error, chosenModel);
    if (!res.headersSent) {
      return res.status(formatted.status).json({ error: formatted.message });
    } else if (!res.writableEnded) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: formatted.message })}\n\n`);
      res.end();
    }
  }
});

export default router;
