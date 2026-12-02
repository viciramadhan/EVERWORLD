import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  NpcAiAction,
  NpcAiResponse,
  NpcEmotion,
  NpcGiftItem,
  NpcMemoryCategory,
} from '../model/worldModels';

export const GEMINI_NPC_MODEL = 'gemini-4-hydrogen';

const VALID_EMOTIONS: readonly NpcEmotion[] = ['senang', 'marah', 'takut', 'netral'];
const VALID_ACTIONS: readonly NpcAiAction[] = [
  'diam',
  'menyapa',
  'mendekati_pemain',
  'menjauh',
  'memberi_item',
  'mengikuti_pemain',
  'mengarahkan_lokasi',
  'mengajak_npc_lain',
];
const VALID_GIFT_ITEMS: readonly NpcGiftItem[] = [
  'NONE',
  'BREAD',
  'BERRIES',
  'HERB',
  'WOOD',
  'STONE',
  'WHEAT',
];
const VALID_MEMORY_CATEGORIES: readonly NpcMemoryCategory[] = [
  'CONVERSATION',
  'GIFT',
  'PROMISE',
  'CONFLICT',
  'HELP',
  'SOCIAL_RUMOR',
  'LIFE_EVENT',
  'WORLD_EVENT',
];

export interface NpcChatRequestPayload {
  playerMessage: string;
  npc: {
    id: string;
    name: string;
    ageYears: number;
    occupation: string;
    personality: string;
    currentAction: string;
    currentEmotion: NpcEmotion;
    emotionIntensity: number;
    relationshipWithPlayer: number;
    relationshipTier: string;
    socialCircle: string;
    energy: number;
    hunger: number;
    happiness: number;
    availableInventoryItems: NpcGiftItem[];
    memoryLog: string[];
    longTermMemories: string[];
    shortTermMemories: string[];
    chatHistory: Array<{ role: 'player' | 'npc'; text: string }>;
  };
  worldContext: {
    worldName: string;
    playerName: string;
    regionName: string;
    timeFormatted: string;
    season: string;
    weather: string;
    day: number;
    year: number;
    economySummary: string;
    nearbyLandmarks: string[];
    nearbyNpcs: string[];
    recentEvents: string[];
  };
}

function cleanShortText(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const collapsed = value.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!collapsed) return fallback;
  return collapsed.slice(0, maxLen);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function normalizeEmotion(value: unknown): NpcEmotion {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase() as NpcEmotion;
    if ((VALID_EMOTIONS as readonly string[]).includes(lower)) {
      return lower;
    }
  }
  return 'netral';
}

export function normalizeAction(value: unknown): NpcAiAction {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase() as NpcAiAction;
    if ((VALID_ACTIONS as readonly string[]).includes(lower)) {
      return lower;
    }
  }
  return 'diam';
}

export function normalizeGiftItem(value: unknown, aksi: NpcAiAction): NpcGiftItem {
  if (aksi !== 'memberi_item') return 'NONE';
  if (typeof value === 'string') {
    const upper = value.trim().toUpperCase() as NpcGiftItem;
    if ((VALID_GIFT_ITEMS as readonly string[]).includes(upper) && upper !== 'NONE') {
      return upper;
    }
  }
  return 'BERRIES';
}

export function normalizeMemoryCategory(value: unknown): NpcMemoryCategory {
  if (typeof value === 'string') {
    const upper = value.trim().toUpperCase() as NpcMemoryCategory;
    if ((VALID_MEMORY_CATEGORIES as readonly string[]).includes(upper)) {
      return upper;
    }
  }
  return 'CONVERSATION';
}

/**
 * Enforces the max-2-short-sentences rule on NPC dialogue while preserving natural punctuation.
 */
export function enforceMaxTwoSentences(rawDialog: string): string {
  const cleaned = cleanShortText(rawDialog, 260, '');
  if (!cleaned) return '';
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 2) {
    return cleaned;
  }
  return `${sentences[0]} ${sentences[1]}`.slice(0, 260).trim();
}

export function parseAndSanitizeNpcAiResponse(rawText: string): NpcAiResponse {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed: unknown = JSON.parse(unfenced);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Format JSON respons AI tidak valid.');
  }
  const rec = parsed as Record<string, unknown>;
  const dialog = enforceMaxTwoSentences(typeof rec.dialog === 'string' ? rec.dialog : '');
  if (!dialog) {
    throw new Error('Respons AI tidak mengandung dialog NPC.');
  }
  const emosi = normalizeEmotion(rec.emosi);
  const aksi = normalizeAction(rec.aksi);
  const item = normalizeGiftItem(rec.item, aksi);
  const lokasi_tujuan = cleanShortText(rec.lokasi_tujuan, 60, '');
  const kategori_memori = normalizeMemoryCategory(rec.kategori_memori);
  const kepentingan_memori = Math.round(clampNumber(rec.kepentingan_memori, 1, 10, 4));
  const ringkasan_memori = cleanShortText(
    rec.ringkasan_memori,
    120,
    `Berbincang singkat dengan pemain (${emosi}).`
  );

  return {
    dialog,
    emosi,
    aksi,
    item,
    lokasi_tujuan,
    kategori_memori,
    kepentingan_memori,
    ringkasan_memori,
  };
}

export function validateNpcChatPayload(
  body: unknown
): { ok: true; data: NpcChatRequestPayload } | { ok: false; error: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Payload permintaan tidak valid.' };
  }
  const rec = body as Record<string, unknown>;
  const playerMessage = cleanShortText(rec.playerMessage, 280, '');
  if (!playerMessage) {
    return { ok: false, error: 'Pesan obrolan tidak boleh kosong.' };
  }

  const rawNpc = rec.npc;
  if (typeof rawNpc !== 'object' || rawNpc === null || Array.isArray(rawNpc)) {
    return { ok: false, error: 'Data NPC tidak ditemukan dalam permintaan.' };
  }
  const npcRec = rawNpc as Record<string, unknown>;
  const npcId = cleanShortText(npcRec.id, 80, '');
  const npcName = cleanShortText(npcRec.name, 60, '');
  if (!npcId || !npcName) {
    return { ok: false, error: 'Identitas NPC tidak lengkap.' };
  }

  const rawMemory = Array.isArray(npcRec.memoryLog) ? npcRec.memoryLog : [];
  const memoryLog = rawMemory
    .slice(-12)
    .map((m) => cleanShortText(m, 160, ''))
    .filter(Boolean);

  const rawLongTerm = Array.isArray(npcRec.longTermMemories) ? npcRec.longTermMemories : [];
  const longTermMemories = rawLongTerm
    .slice(0, 6)
    .map((m) => cleanShortText(m, 140, ''))
    .filter(Boolean);

  const rawShortTerm = Array.isArray(npcRec.shortTermMemories) ? npcRec.shortTermMemories : [];
  const shortTermMemories = rawShortTerm
    .slice(0, 4)
    .map((m) => cleanShortText(m, 120, ''))
    .filter(Boolean);

  const rawInv = Array.isArray(npcRec.availableInventoryItems)
    ? npcRec.availableInventoryItems
    : [];
  const availableInventoryItems = rawInv
    .map((v) => (typeof v === 'string' ? v.trim().toUpperCase() : ''))
    .filter(
      (v): v is NpcGiftItem =>
        (VALID_GIFT_ITEMS as readonly string[]).includes(v) && v !== 'NONE'
    )
    .slice(0, 6);

  const rawHistory = Array.isArray(npcRec.chatHistory) ? npcRec.chatHistory : [];
  const chatHistory = rawHistory
    .slice(-6)
    .map((entry) => {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return null;
      const e = entry as Record<string, unknown>;
      const role = e.role === 'npc' ? 'npc' : e.role === 'player' ? 'player' : null;
      const text = cleanShortText(e.text, 200, '');
      if (!role || !text) return null;
      return { role, text } as { role: 'player' | 'npc'; text: string };
    })
    .filter((item): item is { role: 'player' | 'npc'; text: string } => item !== null);

  const rawWorld =
    typeof rec.worldContext === 'object' &&
    rec.worldContext !== null &&
    !Array.isArray(rec.worldContext)
      ? (rec.worldContext as Record<string, unknown>)
      : {};

  const rawEvents = Array.isArray(rawWorld.recentEvents) ? rawWorld.recentEvents : [];
  const recentEvents = rawEvents
    .slice(-4)
    .map((ev) => cleanShortText(ev, 120, ''))
    .filter(Boolean);

  const rawLandmarks = Array.isArray(rawWorld.nearbyLandmarks) ? rawWorld.nearbyLandmarks : [];
  const nearbyLandmarks = rawLandmarks
    .slice(0, 4)
    .map((lm) => cleanShortText(lm, 80, ''))
    .filter(Boolean);

  const rawNearbyNpcs = Array.isArray(rawWorld.nearbyNpcs) ? rawWorld.nearbyNpcs : [];
  const nearbyNpcs = rawNearbyNpcs
    .slice(0, 3)
    .map((n) => cleanShortText(n, 70, ''))
    .filter(Boolean);

  return {
    ok: true,
    data: {
      playerMessage,
      npc: {
        id: npcId,
        name: npcName,
        ageYears: clampNumber(npcRec.ageYears, 1, 120, 25),
        occupation: cleanShortText(npcRec.occupation, 50, 'Warga Desa'),
        personality: cleanShortText(npcRec.personality, 40, 'Ramah'),
        currentAction: cleanShortText(npcRec.currentAction, 100, 'Beraktivitas di desa'),
        currentEmotion: normalizeEmotion(npcRec.currentEmotion),
        emotionIntensity: clampNumber(npcRec.emotionIntensity, 0, 100, 35),
        relationshipWithPlayer: clampNumber(npcRec.relationshipWithPlayer, 0, 100, 15),
        relationshipTier: cleanShortText(npcRec.relationshipTier, 30, 'Asing'),
        socialCircle: cleanShortText(npcRec.socialCircle, 80, 'Warga desa'),
        energy: clampNumber(npcRec.energy, 0, 100, 75),
        hunger: clampNumber(npcRec.hunger, 0, 100, 75),
        happiness: clampNumber(npcRec.happiness, 0, 100, 75),
        availableInventoryItems,
        memoryLog,
        longTermMemories,
        shortTermMemories,
        chatHistory,
      },
      worldContext: {
        worldName: cleanShortText(rawWorld.worldName, 60, 'Everworld'),
        playerName: cleanShortText(rawWorld.playerName, 60, 'Pengembara'),
        regionName: cleanShortText(rawWorld.regionName, 60, 'Lembah Everdale'),
        timeFormatted: cleanShortText(rawWorld.timeFormatted, 16, '08:00'),
        season: cleanShortText(rawWorld.season, 30, 'Musim Semi'),
        weather: cleanShortText(rawWorld.weather, 30, 'Cerah'),
        day: clampNumber(rawWorld.day, 1, 9999, 1),
        year: clampNumber(rawWorld.year, 1, 999, 1),
        economySummary: cleanShortText(rawWorld.economySummary, 100, 'Ekonomi stabil'),
        nearbyLandmarks,
        nearbyNpcs,
        recentEvents,
      },
    },
  };
}

/**
 * Compact, token-optimized system prompt incorporating Long-Term/Short-Term memory,
 * relationship tier, emotional consistency, personal inventory, and world awareness.
 */
function buildNpcSystemInstruction(payload: NpcChatRequestPayload): string {
  const { npc, worldContext } = payload;
  const longMem =
    npc.longTermMemories.length > 0
      ? npc.longTermMemories.join(' | ')
      : npc.memoryLog.slice(0, 3).join(' | ') || 'Belum ada';
  const shortMem =
    npc.shortTermMemories.length > 0
      ? npc.shortTermMemories.join(' | ')
      : npc.memoryLog.slice(-3).join(' | ') || 'Belum ada';
  const landmarks =
    worldContext.nearbyLandmarks.length > 0 ? worldContext.nearbyLandmarks.join(', ') : 'Alun-alun';
  const peers =
    worldContext.nearbyNpcs.length > 0 ? worldContext.nearbyNpcs.join(', ') : 'Tidak ada di dekatmu';
  const events =
    worldContext.recentEvents.length > 0 ? worldContext.recentEvents.join('; ') : 'Desa tenang';
  const invList =
    npc.availableInventoryItems.length > 0 ? npc.availableInventoryItems.join(', ') : 'KOSONG';

  return [
    `Peran: NPC ${npc.name} (${npc.ageYears} th, ${npc.occupation}, sifat ${npc.personality}, ${npc.socialCircle}) di dunia "${worldContext.worldName}".`,
    `Status: Aktivitas "${npc.currentAction}", Emosi ${npc.currentEmotion} (${Math.round(npc.emotionIntensity)}%), Energi ${Math.round(npc.energy)}%, Lapar ${Math.round(npc.hunger)}%, Bahagia ${Math.round(npc.happiness)}%.`,
    `Relasi dgn ${worldContext.playerName}: ${Math.round(npc.relationshipWithPlayer)}/100 (${npc.relationshipTier}).`,
    `Stok pribadi milikmu: [${invList}].`,
    `Dunia: ${worldContext.regionName}, Th ${worldContext.year} Hr ${worldContext.day} ${worldContext.timeFormatted}, ${worldContext.season}, Cuaca ${worldContext.weather}. ${worldContext.economySummary}.`,
    `Lokasi sekitar: ${landmarks}. Warga dekat: ${peers}. Berita: ${events}.`,
    `Memori Jangka Panjang: ${longMem}.`,
    `Memori Jangka Pendek: ${shortMem}.`,
    'ATURAN KETAT:',
    '1. Bahasa Indonesia alami sesuai karakter, emosi, relasi, dan memori. Jangan mengaku AI.',
    '2. "dialog" WAJIB maksimal 2 kalimat singkat.',
    '3. Usulkan "emosi" konsisten (jika sedang marah/berduka jangan langsung terlalu ceria tanpa alasan kuat).',
    '4. Usulkan "aksi" dari daftar skema (engine akan memvalidasi). Hanya pilih "memberi_item" jika item ada di stok pribadimu & relasi baik; selain itu item="NONE". Pilih "mengarahkan_lokasi" & isi "lokasi_tujuan" jika pemain menanyakan arah/tempat. Pilih "mengikuti_pemain" hanya jika relasi Teman/lebih akrab.',
    '5. Isi "kategori_memori", "kepentingan_memori" (1-10; >=7 untuk janji/konflik/bantuan/hadiah penting), dan "ringkasan_memori" (maks 12 kata).',
  ].join('\n');
}

function buildUserPrompt(payload: NpcChatRequestPayload): string {
  const historyLines =
    payload.npc.chatHistory.length > 0
      ? payload.npc.chatHistory
          .map((m) =>
            m.role === 'player'
              ? `${payload.worldContext.playerName}: ${m.text}`
              : `${payload.npc.name}: ${m.text}`
          )
          .join('\n')
      : '(Baru mulai)';

  return [
    'Obrolan terakhir:',
    historyLines,
    `Ucapan ${payload.worldContext.playerName}: """${payload.playerMessage}"""`,
    'Jawab dalam JSON terstruktur.',
  ].join('\n');
}

const NPC_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    dialog: {
      type: Type.STRING,
      description: 'Jawaban NPC in-character Bahasa Indonesia, maksimal 2 kalimat singkat.',
    },
    emosi: {
      type: Type.STRING,
      enum: ['senang', 'marah', 'takut', 'netral'],
      description: 'Emosi NPC yang konsisten dengan kondisi sebelumnya.',
    },
    aksi: {
      type: Type.STRING,
      enum: [
        'diam',
        'menyapa',
        'mendekati_pemain',
        'menjauh',
        'memberi_item',
        'mengikuti_pemain',
        'mengarahkan_lokasi',
        'mengajak_npc_lain',
      ],
      description: 'Usulan tindakan fisik NPC yang akan divalidasi oleh game engine.',
    },
    item: {
      type: Type.STRING,
      enum: ['NONE', 'BREAD', 'BERRIES', 'HERB', 'WOOD', 'STONE', 'WHEAT'],
      description: 'Item dari stok pribadi NPC jika aksi=memberi_item, selain itu NONE.',
    },
    lokasi_tujuan: {
      type: Type.STRING,
      description: 'Nama bangunan/lokasi jika aksi=mengarahkan_lokasi, selain itu string kosong.',
    },
    kategori_memori: {
      type: Type.STRING,
      enum: ['CONVERSATION', 'GIFT', 'PROMISE', 'CONFLICT', 'HELP', 'WORLD_EVENT'],
      description: 'Kategori memori dari interaksi ini.',
    },
    kepentingan_memori: {
      type: Type.INTEGER,
      description: 'Skor kepentingan memori 1 sampai 10.',
    },
    ringkasan_memori: {
      type: Type.STRING,
      description: 'Ringkasan 1 kalimat singkat (maks 12 kata) untuk memory_log.',
    },
  },
  required: [
    'dialog',
    'emosi',
    'aksi',
    'item',
    'lokasi_tujuan',
    'kategori_memori',
    'kepentingan_memori',
    'ringkasan_memori',
  ],
};

function isRetryableError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('unavailable') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getGeminiClient(): GoogleGenAI {
  const apiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.API_KEY?.trim() ||
    '';
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY belum terpasang di server. Tambahkan kunci Gemini di panel Settings > Secrets lalu coba lagi.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export const GEMINI_REQUEST_TIMEOUT_MS = 12000;

export function mapGeminiApiError(err: unknown): Error {
  if (!(err instanceof Error)) {
    return new Error('Gagal menghasilkan dialog NPC dari Gemini API.');
  }
  const msg = err.message;
  const lower = msg.toLowerCase();
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('aborted')) {
    const mapped = new Error(
      'Permintaan ke layanan AI Gemini melebihi batas waktu. Coba kirim ulang sebentar lagi.'
    );
    (mapped as Error & { statusCode?: number }).statusCode = 504;
    return mapped;
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    const mapped = new Error(
      'Kunci Gemini API tidak valid atau ditolak. Periksa kembali GEMINI_API_KEY di panel Settings > Secrets.'
    );
    (mapped as Error & { statusCode?: number }).statusCode = 403;
    return mapped;
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    const mapped = new Error(
      'Kuota Gemini API sedang penuh. Coba lagi sebentar atau periksa paket API key di Settings > Secrets.'
    );
    (mapped as Error & { statusCode?: number }).statusCode = 429;
    return mapped;
  }
  return err;
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error(`Gemini request timed out after ${timeoutMs}ms`);
          (timeoutErr as Error & { statusCode?: number }).statusCode = 504;
          reject(timeoutErr);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function generateNpcAiReply(
  payload: NpcChatRequestPayload,
  options?: { timeoutMs?: number }
): Promise<NpcAiResponse> {
  const ai = getGeminiClient();
  const systemInstruction = buildNpcSystemInstruction(payload);
  const userPrompt = buildUserPrompt(payload);
  const timeoutMs = options?.timeoutMs ?? GEMINI_REQUEST_TIMEOUT_MS;

  const maxAttempts = 3;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: GEMINI_NPC_MODEL,
          contents: userPrompt,
          config: {
            systemInstruction,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
            responseMimeType: 'application/json',
            responseSchema: NPC_RESPONSE_SCHEMA,
          },
        }),
        timeoutMs
      );

      const rawText = response.text;
      if (!rawText) {
        throw new Error('Model Gemini mengembalikan respons kosong.');
      }
      return parseAndSanitizeNpcAiResponse(rawText);
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        const delayMs = 350 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      break;
    }
  }

  throw mapGeminiApiError(lastError);
}
