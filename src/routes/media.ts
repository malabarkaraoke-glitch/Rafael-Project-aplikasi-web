import express from 'express';
import { db } from '../db/index.ts';
import { aiUsage } from '../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import {
  formatGeminiErrorMessage,
  getGeminiClient,
  IMAGE_LITE_MODEL,
  IMAGE_PRO_MODEL,
  isTransientGeminiError,
} from '../services/geminiClient.ts';
import { checkUserQuota, estimateCostUsd } from '../services/quotaService.ts';

const router = express.Router();

const STANDARD_RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9'];
const PRO_RATIOS = [...STANDARD_RATIOS, '1:4', '1:8', '4:1', '8:1'];
const PRO_SIZES = ['1K', '2K', '4K'];

router.post('/images/generate', requireAuth, async (req: AuthRequest, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'AI belum dikonfigurasi. Set GEMINI_API_KEY di panel Secrets.',
    });
  }

  const uid = req.user!.uid;
  const {
    prompt,
    model = IMAGE_PRO_MODEL,
    aspectRatio = '1:1',
    imageSize = '1K',
    useSearchGrounding = false,
    sourceImageBase64 = null,
    sourceImageMimeType = null,
  } = req.body || {};

  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    return res.status(400).json({ error: 'Prompt gambar tidak boleh kosong.' });
  }
  if (cleanPrompt.length > 4000) {
    return res.status(400).json({ error: 'Prompt maksimal 4000 karakter.' });
  }

  const chosenModel = model === IMAGE_LITE_MODEL ? IMAGE_LITE_MODEL : IMAGE_PRO_MODEL;

  try {
    const quota = await checkUserQuota(uid);
    if (!quota.allowed) {
      return res.status(429).json({ error: quota.reason || 'Kuota AI habis.' });
    }

    const parts: any[] = [];
    if (sourceImageBase64 && sourceImageMimeType) {
      parts.push({
        inlineData: {
          data: String(sourceImageBase64),
          mimeType: String(sourceImageMimeType),
        },
      });
    }
    parts.push({ text: cleanPrompt });

    const validRatios = chosenModel === IMAGE_PRO_MODEL ? PRO_RATIOS : STANDARD_RATIOS;
    const finalRatio = validRatios.includes(String(aspectRatio)) ? String(aspectRatio) : '1:1';
    const finalSize =
      chosenModel === IMAGE_PRO_MODEL && PRO_SIZES.includes(String(imageSize))
        ? String(imageSize)
        : undefined;

    const imageConfig: Record<string, string> = {
      aspectRatio: finalRatio,
    };
    if (finalSize) {
      imageConfig.imageSize = finalSize;
    }

    const config: Record<string, any> = {
      imageConfig,
    };

    if (chosenModel === IMAGE_PRO_MODEL && useSearchGrounding) {
      config.tools = [
        {
          googleSearch: {
            searchTypes: {
              webSearch: {},
              imageSearch: {},
            },
          },
        },
      ];
    }

    let response: any;
    try {
      response = await ai.models.generateContent({
        model: chosenModel,
        contents: { parts },
        config,
      });
    } catch (firstErr: any) {
      if (!isTransientGeminiError(firstErr)) throw firstErr;
      await new Promise((resolve) => setTimeout(resolve, 800));
      response = await ai.models.generateContent({
        model: chosenModel,
        contents: { parts },
        config,
      });
    }

    const images: string[] = [];
    const notes: string[] = [];

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        images.push(`data:${mime};base64,${part.inlineData.data}`);
      } else if (part.text) {
        notes.push(part.text);
      }
    }

    if (images.length === 0) {
      return res.status(422).json({
        error: notes.join('\n') || 'Model tidak mengembalikan gambar. Coba perjelas deskripsi prompt Anda.',
      });
    }

    await db.insert(aiUsage).values({
      userUid: uid,
      model: chosenModel,
      requestCount: 1,
      inputTokens: Math.ceil(cleanPrompt.length / 4),
      outputTokens: 1000,
      estimatedCostUsd: estimateCostUsd(chosenModel, 500, 1500),
    });

    res.json({
      images,
      text: notes.join('\n'),
      model: chosenModel,
    });
  } catch (error: any) {
    console.error('[POST /api/images/generate]:', error);
    const formatted = formatGeminiErrorMessage(error, chosenModel);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

export default router;
