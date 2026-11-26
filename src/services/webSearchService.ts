import { ThinkingLevel } from '@google/genai';
import { DEFAULT_CHAT_MODEL, getGeminiClient } from './geminiClient.ts';

export interface WebSearchResult {
  title: string;
  url: string;
  content: string;
  sourceType?: 'web' | 'url';
  accessStatus?: 'ok' | 'restricted';
}

export async function searchWebAndUrls(
  query: string,
  urlsInPrompt: string[] = [],
  isRobloxContext = false
): Promise<{ provider: string; results: WebSearchResult[]; urlNotes: string }> {
  const results: WebSearchResult[] = [];
  const seenUrls = new Set<string>();
  let urlNotes = '';

  const addResult = (item: WebSearchResult) => {
    const cleanUrl = String(item.url || '').trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return;
    if (seenUrls.has(cleanUrl)) return;
    seenUrls.add(cleanUrl);
    results.push({
      title: String(item.title || cleanUrl).slice(0, 120),
      url: cleanUrl,
      content: String(item.content || ''),
      sourceType: item.sourceType || 'web',
      accessStatus: item.accessStatus || 'ok',
    });
  };

  // 1. Tavily Search (if configured)
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey && tavilyKey.trim().length > 0 && query.trim()) {
    try {
      const searchQuery = isRobloxContext ? `Roblox Luau ${query}` : query;
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: tavilyKey,
          query: searchQuery,
          search_depth: 'basic',
          max_results: 5,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of data.results || []) {
          addResult({
            title: String(r.title || 'Sumber Web'),
            url: String(r.url || ''),
            content: String(r.content || ''),
            sourceType: 'web',
            accessStatus: 'ok',
          });
        }
      }
    } catch (err) {
      console.error('Tavily search error:', err);
    }
  }

  // 2. Built-in Gemini Google Search Grounding + URL Context (respects web owner permissions)
  const ai = getGeminiClient();
  if (!ai) {
    return { provider: results.length ? 'tavily' : 'none', results, urlNotes };
  }

  try {
    const cleanUrls = urlsInPrompt.filter((u) => /^https?:\/\//i.test(u)).slice(0, 5);
    const tools: any[] = [{ googleSearch: {} }];
    if (cleanUrls.length > 0) {
      tools.push({ urlContext: {} });
    }

    const promptText =
      cleanUrls.length > 0
        ? `Telusuri informasi untuk permintaan berikut dan baca isi halaman web ini jika diizinkan oleh pemilik web: ${cleanUrls.join(', ')}. Permintaan user: ${query}. Berikan ringkasan fakta penting beserta link yang relevan.`
        : isRobloxContext
          ? `Cari informasi, dokumentasi, atau link resmi terbaru soal Roblox Studio / Luau untuk permintaan ini: ${query}. Berikan ringkasan fakta singkat dan pastikan URL sumber tersedia.`
          : `Cari informasi terbaru dan link website yang paling relevan dan terpercaya untuk permintaan ini: ${query}. Berikan ringkasan singkat agar user mendapat link yang tepat.`;

    const response = await ai.models.generateContent({
      model: DEFAULT_CHAT_MODEL,
      contents: promptText,
      config: {
        tools,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const candidate: any = response.candidates?.[0];
    const chunks = candidate?.groundingMetadata?.groundingChunks || [];
    for (const c of chunks) {
      if (c?.web?.uri) {
        addResult({
          title: String(c.web.title || new URL(c.web.uri).hostname),
          url: String(c.web.uri),
          content: response.text?.slice(0, 400) || '',
          sourceType: 'web',
          accessStatus: 'ok',
        });
      }
    }

    const urlMetaList = candidate?.urlContextMetadata?.urlMetadata || [];
    for (const meta of urlMetaList) {
      const urlStr = String(meta?.retrievedUrl || '');
      const statusStr = String(meta?.urlRetrievalStatus || '');
      const ok = statusStr.includes('SUCCESS');
      if (urlStr) {
        addResult({
          title: (() => {
            try {
              return new URL(urlStr).hostname;
            } catch {
              return urlStr;
            }
          })(),
          url: urlStr,
          content: ok
            ? response.text?.slice(0, 500) || 'Halaman berhasil dibaca.'
            : `Akses halaman tidak diizinkan atau gagal (${statusStr}).`,
          sourceType: 'url',
          accessStatus: ok ? 'ok' : 'restricted',
        });
        if (!ok) {
          urlNotes += `\nCatatan akses URL ${urlStr}: pemilik website atau server tidak mengizinkan pembacaan otomatis (${statusStr}).`;
        }
      }
    }

    if (response.text && results.length > 0 && !urlNotes) {
      urlNotes = response.text.slice(0, 700);
    }

    return {
      provider: cleanUrls.length > 0 ? 'google_search_url_context' : 'google_search',
      results: results.slice(0, 6),
      urlNotes,
    };
  } catch (err) {
    console.error('Google Search / URL Context error:', err);
    return { provider: results.length ? 'tavily' : 'none', results, urlNotes };
  }
}

export async function searchRobloxWeb(query: string): Promise<{ provider: string; results: WebSearchResult[] }> {
  const res = await searchWebAndUrls(query, [], true);
  return { provider: res.provider, results: res.results };
}
