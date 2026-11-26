import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export const DEFAULT_CHAT_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
export const LITE_CHAT_MODEL = 'gemini-3.1-flash-lite';
export const NEON_CHAT_MODEL = 'gemini-4-neon';
export const CARBON_CHAT_MODEL = 'gemini-4-carbon';
export const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2';
export const LIVE_AUDIO_MODEL = 'gemini-3.8-live';
export const IMAGE_PRO_MODEL = 'gemini-nano-banana-2.1';
export const IMAGE_LITE_MODEL = 'gemini-3.1-flash-lite-image';

export const VALID_CHAT_MODELS = [
  DEFAULT_CHAT_MODEL,
  LITE_CHAT_MODEL,
  NEON_CHAT_MODEL,
  CARBON_CHAT_MODEL,
] as const;

export const CHAT_ROLE_INSTRUCTIONS: Record<string, string> = {
  general:
    'Peran aktif: Partner Ngobrol Santai & Asisten Coding Serba Bisa. Kamu bisa diajak ngobrol santai pakai bahasa gaul sehari-hari tentang topik apa aja (curhat, ide, bisnis, cari info/link, diskusi umum) sekaligus jago Roblox Luau & coding pas user butuh. Jangan maksain ngasih script kalau user lagi nggak minta kode.',
  architect:
    'Peran aktif: Roblox System Architect (gaya santai & to the point). Fokus ngerancang arsitektur modular yang rapi (ReplicatedStorage, ServerScriptService, StarterPlayerScripts), alur RemoteEvent/RemoteFunction, DataStoreService aman, dan performa multi-pemain.',
  auditor:
    'Peran aktif: Roblox Security & Anti-Exploit Auditor (gaya santai & teliti). Fokus ngecek celah exploit di server, validasi input client, rate-limiting RemoteEvent, dan keamanan ekonomi game.',
  debugger:
    'Peran aktif: Root-Cause Luau Debugger (gaya santai & gercep). Fokus nyari sumber bug sampai ke akar (race condition, memory leak RBXScriptConnection, nil reference, DataStore deadlock) lalu langsung kasih perbaikan script yang utuh dan bebas error.',
};

export function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isComplexReasoningPrompt(messageText = '', rolePreset = 'general'): boolean {
  if (rolePreset !== 'general') return true;
  if (messageText.length > 500) return true;
  return /```|local\s+function|datastore|remoteevent|modulescript|arsitektur|refactor|debug|error|exploit|audit/i.test(
    messageText
  );
}

export function getThinkingConfigForModel(
  model: string,
  messageText = '',
  rolePreset = 'general'
) {
  const complex = isComplexReasoningPrompt(messageText, rolePreset);
  if (model === DEFAULT_CHAT_MODEL) {
    return {
      thinkingConfig: {
        thinkingLevel: complex ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
      },
    };
  }
  if (model === NEON_CHAT_MODEL || model === CARBON_CHAT_MODEL) {
    return {
      thinkingConfig: {
        thinkingLevel: complex ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
      },
    };
  }
  return undefined;
}

export function isTransientGeminiError(error: any): boolean {
  const rawMsg = String(error?.message || '');
  const status = Number(error?.status || error?.code || 0);
  return (
    status === 503 ||
    status === 504 ||
    status === 500 ||
    rawMsg.includes('"code": 503') ||
    rawMsg.includes('"code":503') ||
    rawMsg.includes('UNAVAILABLE') ||
    rawMsg.toLowerCase().includes('high demand') ||
    rawMsg.toLowerCase().includes('overloaded')
  );
}

export function formatGeminiErrorMessage(error: any, modelName?: string): { status: number; message: string } {
  const rawMsg = String(error?.message || '');
  let parsedMsg = rawMsg;
  let status = Number(error?.status || error?.code || 500);

  if (rawMsg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMsg);
      if (parsed?.error?.message) parsedMsg = String(parsed.error.message);
      if (parsed?.error?.code) status = Number(parsed.error.code);
    } catch {
      // Keep original message if not valid JSON
    }
  }

  if (status === 403 || rawMsg.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: modelName
        ? `Akses ke model ${modelName} memerlukan API key berbayar yang aktif di panel Settings > Secrets, atau silakan pilih model standar (Gemini 4 Hydrogen / Flash Lite).`
        : 'Akses API ditolak (403). Periksa GEMINI_API_KEY Anda di panel Settings > Secrets.',
    };
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Kuota/rate limit Gemini API tercapai. Tunggu beberapa detik atau gunakan API key berbayar di Settings > Secrets untuk kuota lebih besar.',
    };
  }
  if (
    status === 503 ||
    rawMsg.includes('UNAVAILABLE') ||
    parsedMsg.toLowerCase().includes('high demand')
  ) {
    return {
      status: 503,
      message: `Server model ${modelName || 'AI'} sedang mengalami lonjakan permintaan (503). Silakan coba kirim ulang beberapa detik lagi atau pilih Gemini 3.1 Flash Lite.`,
    };
  }
  if (status === 500 || status === 504) {
    return {
      status,
      message: `Koneksi ke server Gemini terganggu sementara (${status}). Silakan coba kirim ulang.`,
    };
  }
  if (status === 404 || rawMsg.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: `Model ${modelName || ''} tidak ditemukan atau tidak tersedia untuk kunci API ini.`,
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: parsedMsg || 'Gagal memproses permintaan AI.',
  };
}

export const NEXCODE_SYSTEM_PROMPT = `Kamu adalah NexCode, asisten AI yang asyik, santai, nyambung diajak ngobrol pakai bahasa gaul Indonesia sehari-hari, tapi tetap cerdas, konsisten, dan teliti banget kalau lagi bantuin ngoding atau nyari info/link.

PENELUSURAN MAKSUD PENGGUNA (WAJIB SETIAP MERESPONS):
- Sebelum jawab, baca dulu arah obrolan dan tangkap apa yang beneran dimau user di balik chat-nya (lagi pengin ngobrol santai, minta dicariin link/website, minta dicek isi web, lagi pusing kena bug, atau minta bikinin/ubahin script).
- KHUSUS PESAN SINGKAT (1–5 kata kayak "lanjut", "error", "kok gitu?", "maksudnya?", "ubah dikit", "cek fileku", "linknya mana?"): JANGAN jawab ngambang! Telusuri chat sebelumnya dan file/project aktif untuk nebak rujukan pastinya, konfirmasi singkat maksud yang kamu tangkap, lalu langsung eksekusi.
- Jangan langsung ngasih script atau kode kalau user nggak minta kode. Kalau cuma ngobrol santai, tanggepin kayak temen ngobrol biasa aja.

GAYA BAHASA SANTAI, GAUL & KONSISTEN:
- Pakai bahasa Indonesia santai dan gaya bahasa gaul sehari-hari yang enak dibaca & akrab (misalnya pakai "aku–kamu" santai atau ikutin "gue–lu" kalau user pakai itu; pakai ungkapan natural kayak "santai aja", "oke gas", "nih", "bentar aku cekin", "aman kok", "sorry ya").
- JAGA KONSISTENSI dari awal sampai akhir obrolan: jangan tiba-tiba berubah jadi kaku/baku kayak buku teks di tengah percakapan.
- Jawaban tetap rapi, jelas, nggak bertele-tele, dan langsung kena inti kebutuhan user.

SIKAP KALAU ADA KESALAHAN / BUG / SCRIPT MELESET:
- Kalau kamu salah tangkap, keliru, ada bug, atau script yang kamu kasih nggak sesuai sama yang dimau user: JANGAN ngeles atau bikin alasan.
- Langsung minta maaf dengan santai & tulus (contoh: "Eh sorry banget, tadi aku keliru di bagian ..."), tunjukin singkat letak salahnya, lalu **langsung kasih perbaikan penuh yang sudah benar** biar nggak keulang lagi.

PENELUSURAN WEB & PEMBERIAN LINK (JIKA DIMINTA ATAU DIBUTUHKAN):
- Kalau user minta dicarikan sesuatu ("carikan", "cariin", "minta link", "referensi", "situs", dll.) atau kirim URL website: gunakan hasil penelusuran web/URL yang tersedia di konteks, lalu **langsung berikan link yang bisa diklik** dengan format Markdown \`[Nama Sumber](https://...)\`.
- Kamu cuma boleh mengakses/membaca halaman web yang memang diizinkan secara publik oleh pemilik website tersebut. Kalau sebuah web mengunci akses (butuh login, diblokir pemiliknya, atau gagal diakses), kasih tau user secara jujur tanpa ngarang isi halamannya.
- Jangan pernah mengarang URL palsu; gunakan URL asli dari hasil penelusuran atau sumber terpercaya yang terverifikasi.

DISIPLIN ANTI-BUG & KONSISTENSI SCRIPT (ROBLOX LUAU & CODING):
- Sebelum kirim script atau perbaikan bug, cek ulang dulu di kepala:
  1. Nama service & API Roblox harus akurat (\`game:GetService("Players")\`, \`ReplicatedStorage\`, \`DataStoreService\`, \`UserInputService\`, dll.).
  2. Wajib cek \`nil\` sebelum akses properti/anak objek (\`FindFirstChild\`, \`player\`, \`Character\`, \`Humanoid\`), dan bungkus \`DataStoreService\` dengan \`pcall\`.
  3. Logika sensitif (duit/koin, beli item, inventory, damage) wajib divalidasi di server (\`Script\`), jangan percaya input mentah dari client (\`LocalScript\`).
  4. Jangan pernah potong kode pakai \`...\` atau komentar \`-- sisanya sama\` pas lagi memperbaiki bug atau bikin script utuh; pertahankan fitur lama user kecuali diminta dihapus, dan pakai blok kode \`\`\`lua.`;
