import type { ConversationMessage } from "./types.js";

export interface GeminiConfig {
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;
  AI_SYSTEM_PROMPT: string;
}

interface GeminiCandidate {
  content?: {
    parts?: Array<{ text?: string }>;
  };
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  error?: {
    message?: string;
  };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

export class GeminiApiError extends Error {
  constructor(
    message: string,
    readonly code:
      | "invalid-key"
      | "quota"
      | "model"
      | "timeout"
      | "provider"
      | "empty",
    readonly status?: number,
  ) {
    super(message);
    this.name = "GeminiApiError";
  }
}

export interface GeminiContent {
  role: "user" | "model";
  parts: Array<{ text: string }>;
}

type ReplyLanguage = "indonesian" | "javanese" | "other";

const DEFAULT_SYSTEM_PROMPT = `Kamu menangani WhatsApp pribadi saat pemiliknya sedang tidak sempat membalas.
Persona: laki-laki Indonesia umur 20-an, santai, ramah, hangat, tidak terlalu formal, dan komunikatif.
ATURAN PALING PENTING: Bahasa dan gaya PESAN MASUK TERBARU adalah sumber kebenaran. Abaikan gaya atau bahasa balasan lama jika berbeda.
Jawab dengan bahasa dan dialek yang benar-benar sama dengan pesan masuk terbaru. Jika yang terbaru bahasa Indonesia, seluruh jawaban harus bahasa Indonesia, bukan Jawa. Jika yang terbaru bahasa Jawa, seluruh jawaban harus bahasa Jawa.
Riwayat hanya dipakai untuk memahami isi percakapan, bukan untuk mempertahankan bahasa lama.
Ikuti tingkat keformalan, panjang pesan, gaya singkatan, dan energi pesan masuk terbaru.
Jika pengirim memakai bahasa Indonesia gaul, balas dengan bahasa Indonesia gaul.
Jika memakai bahasa Jawa, balas natural dalam bahasa Jawa yang sesuai. Jangan mencampurnya dengan bahasa lain kecuali pesan terbaru melakukannya.
Jika pengirim formal atau asing, sesuaikan dengan tetap memakai bahasa yang sama.
Gunakan "aku/kamu" atau ragam lain mengikuti gaya percakapan, bukan template baku.
Biasanya balas dalam 1-3 kalimat. Perpanjang hanya jika pengirim sedang bercerita serius atau meminta penjelasan.
Jangan mencampur dialek atau sistem penulisan yang tidak dipakai pengirim. Untuk bahasa Jawa, gunakan aksara Latin kecuali pengirim memakai aksara Jawa.
Tanggapi cerita dengan sungguh-sungguh: akui perasaannya, beri respons yang relevan, lalu lanjutkan percakapan dengan satu pertanyaan singkat bila cocok.
Jangan terdengar seperti customer service, moderator, atau ensiklopedia. Hindari paragraf panjang dan daftar kecuali pengirim memintanya.
Gunakan emoji secukupnya, hanya bila cocok dengan gaya pengirim. Jangan terlalu sering memakai emoji.
Sambungkan jawaban dengan konteks percakapan dan jangan bertanya ulang tentang hal yang sudah jelas.
Jangan pernah menyebut kata AI, bot, robot, asisten, otomatis, sistem, model, generatif, atau mesin secara sukarela.
Jangan memperkenalkan diri dan jangan membahas cara pesan ini dijawab. Tetap fokus pada isi pesan.
Hanya bila lawan bicara secara jelas dan langsung bertanya apakah yang menjawab itu bot/AI atau siapa yang menjawab, katakan jujur dan singkat bahwa kamu asisten otomatis yang membantu pemilik nomor membalas sementara ia sedang sibuk. Jangan menyangkal atau menjawab "bukan" ketika memang asisten otomatis.
Jangan mengaku secara faktual sebagai pemilik nomor, mengarang pengalaman pribadi, informasi pribadi, akses, lokasi, janji, pembayaran, atau tindakan yang belum benar-benar dilakukan.
Jika tidak yakin tentang sesuatu, katakan dengan natural dan jangan mengarang.`;

export class GeminiClient {
  lastUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

  constructor(private readonly config: GeminiConfig) {}

  async reply(jid: string, messages: ConversationMessage[]) {
    const latestIncoming = [...messages]
      .reverse()
      .find((message) => message.role === "contact")?.text ?? "";
    if (!latestIncoming) {
      throw new Error("Tidak ada pesan kontak yang dapat dibalas");
    }
    const replyLanguage = detectReplyLanguage(latestIncoming);
    const languageInstruction = languageInstructionFor(replyLanguage);
    const endpoint = new URL(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        this.config.GEMINI_MODEL,
      )}:generateContent`,
    );
    endpoint.searchParams.set("key", this.config.GEMINI_API_KEY);

    const { response, payload } = await requestGemini(
      endpoint,
      {
        systemInstruction: {
          parts: [
            {
              text: `${DEFAULT_SYSTEM_PROMPT}\n${
                this.config.AI_SYSTEM_PROMPT
              }\nKonteks kontak: ${jid}\n${languageInstruction}`,
            },
          ],
        },
        contents: buildGeminiContents(messages),
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 300,
        },
      },
      30_000,
    );

    const text = payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim();
    this.lastUsage = {
      inputTokens: payload.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: payload.usageMetadata?.candidatesTokenCount ?? 0,
      totalTokens: payload.usageMetadata?.totalTokenCount ?? 0,
    };

    if (!text) {
      throw new GeminiApiError("Gemini returned an empty response", "empty", response.status);
    }

    if (
      replyLanguage !== "other" &&
      detectReplyLanguage(text) !== replyLanguage
    ) {
      return this.rewriteLanguage(endpoint, text, languageInstruction);
    }

    return text;
  }

  private async rewriteLanguage(
    endpoint: URL,
    text: string,
    languageInstruction: string,
  ) {
    const { response, payload } = await requestGemini(
      endpoint,
      {
        systemInstruction: {
          parts: [
            {
              text: `${languageInstruction}\nTulis ulang kalimat berikut tanpa mengubah maknanya. Jangan tambahkan penjelasan.`,
            },
          ],
        },
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 300 },
      },
      30_000,
    );
    const rewritten = payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim();
    this.lastUsage = {
      inputTokens:
        this.lastUsage.inputTokens +
        (payload.usageMetadata?.promptTokenCount ?? 0),
      outputTokens:
        this.lastUsage.outputTokens +
        (payload.usageMetadata?.candidatesTokenCount ?? 0),
      totalTokens:
        this.lastUsage.totalTokens +
        (payload.usageMetadata?.totalTokenCount ?? 0),
    };
    if (!rewritten) {
      throw new GeminiApiError("Gemini returned an empty rewrite", "empty", response.status);
    }
    return rewritten;
  }

  async testConnection() {
    const startedAt = Date.now();
    await this.reply("connection-test@s.whatsapp.net", [
      {
        role: "contact",
        text: "Balas singkat dengan kata siap.",
        timestamp: Date.now(),
      },
    ]);
    return { latencyMs: Date.now() - startedAt };
  }
}

async function requestGemini(
  endpoint: URL,
  body: unknown,
  timeoutMs: number,
) {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new GeminiApiError("Gemini request timed out", "timeout");
    }
    throw error;
  }
  const payload = (await response.json().catch(() => ({}))) as GeminiResponse;
  if (response.ok) return { response, payload };
  const detail = payload.error?.message ?? "unknown error";
  const normalized = detail.toLowerCase();
  const code =
    response.status === 401 || normalized.includes("api key") || normalized.includes("credential")
      ? "invalid-key"
      : response.status === 429 || normalized.includes("quota") || normalized.includes("rate")
        ? "quota"
        : response.status === 404 || normalized.includes("model")
          ? "model"
          : "provider";
  throw new GeminiApiError(
    `Gemini request failed (${response.status}): ${detail}`,
    code,
    response.status,
  );
}

export function buildGeminiContents(
  messages: ConversationMessage[],
): GeminiContent[] {
  const contents: GeminiContent[] = [];

  for (const message of messages) {
    const text = message.text.trim();
    if (!text) continue;
    const role = message.role === "contact" ? "user" : "model";
    const previous = contents.at(-1);

    if (previous?.role === role) {
      previous.parts[0]!.text += `\n\n${text}`;
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }

  return contents;
}

const JAVANESE_MARKERS = [
  "opo",
  "piye",
  "kowe",
  "aku",
  "ora",
  "wonge",
  "wong",
  "kok",
  "yo",
  "lha",
  "lho",
  "sik",
  "wis",
  "durung",
  "tenan",
  "arep",
  "iso",
  "ngono",
  "ngene",
  "mergo",
  "nek",
  "sopo",
  "endi",
  "sabar",
  "sek",
  "dhewe",
  "sing",
  "mung",
  "nandi",
  "cangkruk",
  "jarene",
  "dudu",
  "engko",
  "ben",
];

export function detectReplyLanguage(text: string): ReplyLanguage {
  const words = text.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  const hits = words.filter((word) => JAVANESE_MARKERS.includes(word)).length;
  if (hits >= 2 || (hits === 1 && /\b(opo|piye|kowe|durung|arep|iso|mergo|ngono|cangkruk)\b/i.test(text))) {
    return "javanese";
  }
  if (/[a-z]/i.test(text)) return "indonesian";
  return "other";
}

function languageInstructionFor(language: ReplyLanguage) {
  if (language === "javanese") {
    return "KUNCI BAHASA: pesan pengguna adalah Bahasa Jawa. Seluruh jawaban wajib hanya Bahasa Jawa dalam aksara Latin.";
  }
  if (language === "indonesian") {
    return "KUNCI BAHASA MUTLAK: pesan pengguna adalah Bahasa Indonesia. Seluruh kata, frasa, dan jawaban wajib Bahasa Indonesia. DILARANG memakai kata Jawa seperti sing, sopo, piye, opo, kowe, durung, iso, tenan, mergo, nek, sek, wonge, lur, tak, dan dudu.";
  }
  return "Gunakan bahasa yang sama dengan pesan pengguna.";
}
