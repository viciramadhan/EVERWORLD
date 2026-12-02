import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { NpcAiAction, NpcAiResponse, NpcEmotion, NpcGiftItem } from '../model/worldModels';

export const GEMINI_NPC_MODEL = 'gemini-4-hydrogen';

const VALID_EMOTIONS: readonly NpcEmotion[] = ['senang', 'marah', 'takut', 'netral'];
const VALID_ACTIONS: readonly NpcAiAction[] = [
  'diam',
  'mendekati_pemain',
  'menjauh',
  'memberi_item',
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
    relationshipWithPlayer: number;
    energy: number;
    hunger: number;
    happiness: number;
    memoryLog: string[];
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
    ringkasan_memori,
  };
}

export function validateNpcChatPayload(body: unknown): { ok: true; data: NpcChatRequestPayload } | { ok: false; error: string } {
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

  const rawHistory = Array.isArray(npcRec.chatHistory) ? npcRec.chatHistory : [];
  const chatHistory = rawHistory
    .slice(-8)
    .map((entry) => {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return null;
      const e = entry as Record<string, unknown>;
      const role = e.role === 'npc' ? 'npc' : e.role === 'player' ? 'player' : null;
      const text = cleanShortText(e.text, 220, '');
      if (!role || !text) return null;
      return { role, text } as { role: 'player' | 'npc'; text: string };
    })
    .filter((item): item is { role: 'player' | 'npc'; text: string } => item !== null);

  const rawWorld =
    typeof rec.worldContext === 'object' && rec.worldContext !== null && !Array.isArray(rec.worldContext)
      ? (rec.worldContext as Record<string, unknown>)
      : {};

  const rawEvents = Array.isArray(rawWorld.recentEvents) ? rawWorld.recentEvents : [];
  const recentEvents = rawEvents
    .slice(-5)
    .map((ev) => cleanShortText(ev, 140, ''))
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
        relationshipWithPlayer: clampNumber(npcRec.relationshipWithPlayer, 0, 100, 10),
        energy: clampNumber(npcRec.energy, 0, 100, 75),
        hunger: clampNumber(npcRec.hunger, 0, 100, 75),
        happiness: clampNumber(npcRec.happiness, 0, 100, 75),
        memoryLog,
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
        recentEvents,
      },
    },
  };
}

function buildNpcSystemInstruction(payload: NpcChatRequestPayload): string {
  const { npc, worldContext } = payload;
  const memoriesText =
    npc.memoryLog.length > 0
      ? npc.memoryLog.map((m, idx) => `${idx + 1}. ${m}`).join('\n')
      : 'Belum ada catatan khusus.';
  const eventsText =
    worldContext.recentEvents.length > 0
      ? worldContext.recentEvents.map((ev) => `- ${ev}`).join('\n')
      : '- Desa berjalan tenang dan damai.';

  return [
    `Kamu berperan penuh sebagai NPC bernama ${npc.name} di dunia RPG hidup "${worldContext.worldName}".`,
    `Identitasmu: Usia ${npc.ageYears} tahun, Pekerjaan ${npc.occupation}, Sifat utama ${npc.personality}.`,
    `Kondisimu saat ini: Aktivitas "${npc.currentAction}", Emosi sekarang "${npc.currentEmotion}", Energi ${Math.round(npc.energy)}%, Kenyang ${Math.round(npc.hunger)}%, Kebahagiaan ${Math.round(npc.happiness)}%, Relasi dengan ${worldContext.playerName} ${Math.round(npc.relationshipWithPlayer)}/100.`,
    `Konteks dunia: Wilayah ${worldContext.regionName}, Tahun ${worldContext.year} Hari ${worldContext.day} pukul ${worldContext.timeFormatted}, ${worldContext.season}, Cuaca ${worldContext.weather}.`,
    `Kejadian sekitar terbaru:\n${eventsText}`,
    `Memori pribadi (memory_log) yang harus selalu kamu ingat dan hubungkan bila relevan:\n${memoriesText}`,
    'ATURAN WAJIB:',
    '1. Jawab selalu dalam Bahasa Indonesia alami yang sesuai karakter, pekerjaan, sifat, dan emosimu.',
    '2. Field "dialog" WAJIB maksimal 2 kalimat singkat, padat, hidup, dan tidak bertele-tele. Jangan menyebut dirimu AI atau model bahasa.',
    '3. Pilih "emosi" dari: "senang", "marah", "takut", atau "netral" sesuai ucapan pemain dan memorimu.',
    '4. Pilih "aksi" fisik otonom dari: "diam", "mendekati_pemain", "menjauh", atau "memberi_item".',
    '   - Gunakan "memberi_item" hanya jika kamu merasa sangat senang/berterima kasih atau pemain meminta bantuan wajar dan relasi cukup baik; pilih field "item" dari BREAD, BERRIES, HERB, WOOD, STONE, atau WHEAT yang cocok dengan profesimu.',
    '   - Jika tidak memberi item, isi "item" dengan "NONE".',
    '   - Gunakan "menjauh" jika kamu takut atau sangat marah/terancam.',
    '   - Gunakan "mendekati_pemain" jika kamu antusias, ramah, atau ingin menyapa lebih dekat.',
    '5. Isi "ringkasan_memori" dengan 1 kalimat sangat singkat (maksimal 12 kata) merangkum inti obrolan ini untuk disimpan ke memory_log.',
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
      : '(Percakapan baru dimulai)';

  return [
    'Riwayat obrolan terakhir:',
    historyLines,
    '',
    `Ucapan terbaru dari ${payload.worldContext.playerName}:`,
    `"""${payload.playerMessage}"""`,
    '',
    'Balas sebagai karakter NPC dalam format JSON sesuai skema.',
  ].join('\n');
}

const NPC_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    dialog: {
      type: Type.STRING,
      description: 'Jawaban NPC in-character dalam Bahasa Indonesia, maksimal 2 kalimat singkat.',
    },
    emosi: {
      type: Type.STRING,
      enum: ['senang', 'marah', 'takut', 'netral'],
      description: 'Kondisi emosi NPC setelah mendengar ucapan pemain.',
    },
    aksi: {
      type: Type.STRING,
      enum: ['diam', 'mendekati_pemain', 'menjauh', 'memberi_item'],
      description: 'Tindakan fisik otonom yang dilakukan NPC di layar game.',
    },
    item: {
      type: Type.STRING,
      enum: ['NONE', 'BREAD', 'BERRIES', 'HERB', 'WOOD', 'STONE', 'WHEAT'],
      description: 'Item yang diberikan jika aksi adalah memberi_item, selain itu NONE.',
    },
    ringkasan_memori: {
      type: Type.STRING,
      description: 'Ringkasan 1 kalimat singkat (maks 12 kata) untuk dicatat di memory_log NPC.',
    },
  },
  required: ['dialog', 'emosi', 'aksi', 'item', 'ringkasan_memori'],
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
  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim() || '';
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY belum dikonfigurasi di server.');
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

export async function generateNpcAiReply(payload: NpcChatRequestPayload): Promise<NpcAiResponse> {
  const ai = getGeminiClient();
  const systemInstruction = buildNpcSystemInstruction(payload);
  const userPrompt = buildUserPrompt(payload);

  const maxAttempts = 3;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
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
      });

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

  throw lastError instanceof Error ? lastError : new Error('Gagal menghasilkan dialog NPC dari Gemini API.');
}
