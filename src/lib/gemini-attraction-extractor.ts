import { Attraction, ReferenceSource } from "@/types/attraction";
import {
  AttractionExtractor,
  ExtractResult,
  MockAttractionExtractor,
} from "@/lib/attraction-extractor";
import { blockedWarnings, buildSourceBlocks, hashString } from "@/lib/fetch-page";

/**
 * 用 Google Gemini（免費方案）擷取候選景點。
 *
 * 特色：免費、取得金鑰不需信用卡（Google AI Studio）。
 * 直接呼叫 Gemini REST API（不需額外安裝 SDK），要求以 JSON schema 回傳結構化結果。
 * 任何一步失敗都回退到 MockAttractionExtractor，前端流程永不中斷。
 */

// 用 -latest 別名，自動指向最新的免費 flash 模型（避免 Google 換版後模型 id 失效）
const MODEL = "gemini-flash-latest";

/** Gemini 的 responseSchema（型別用大寫，是 OpenAPI 子集） */
const GEMINI_SCHEMA = {
  type: "OBJECT",
  properties: {
    attractions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          description: { type: "STRING" },
          tags: { type: "ARRAY", items: { type: "STRING" } },
          lat: { type: "NUMBER" },
          lng: { type: "NUMBER" },
          sourceIndex: { type: "INTEGER" },
          day: {
            type: "INTEGER",
            description: "參考資料若標示此景點在第幾天造訪就填（從 1 開始），沒標示填 0",
          },
        },
        required: ["name", "description", "tags", "lat", "lng", "sourceIndex", "day"],
      },
    },
  },
  required: ["attractions"],
};

const SYSTEM_INSTRUCTION =
  "你是專業的旅遊規劃助理。請只根據使用者提供的參考資料，擷取其中實際提到、" +
  "或該連結明確涉及的旅遊景點，整理成候選清單。務必：\n" +
  "1. 只列出參考資料真正相關的景點，不要虛構、不要塞入其他地區的知名景點。\n" +
  "2. 每個景點填入真實的經緯度座標（lat/lng，供路線規劃使用）。\n" +
  "3. 名稱、描述、標籤都用繁體中文；描述 30 字內；標籤 2–4 個。\n" +
  "4. 若某筆來源是旅行社的行程／套裝頁，請拆出該行程會造訪的各個景點。\n" +
  "5. sourceIndex 填此景點來自第幾筆來源（從 0 開始）。\n" +
  "6. 若參考資料有標示「第一天、第二天…」或「Day 1、Day 2…」，就在 day 填該景點屬於第幾天（從 1 開始）；" +
  "沒有標示天數就填 0。標示為『自由行／自由活動』的那天沒有景點，不用產生。\n" +
  "7. 絕對不要把「機場入境」「機場離境」「入境」「離境」「登機」「回程」「飯店」「旅館」" +
  "這類表示行程本身出發／返回機場或當晚住宿飯店的字樣當成景點列出來——這些是行程的起訖點，" +
  "系統會用航班與住宿資料另外處理，不需要（也不應該）出現在景點清單裡。只有當文字明確描述" +
  "「參觀機場的某個景觀台/主題設施」等真正的觀光行為時才視為景點。";

interface RecordedAttraction {
  name: string;
  description: string;
  tags: string[];
  lat: number;
  lng: number;
  sourceIndex: number;
  day: number;
}

export class GeminiAttractionExtractor implements AttractionExtractor {
  private fallback = new MockAttractionExtractor();

  constructor(private apiKey: string) {}

  async extract(sources: ReferenceSource[]): Promise<ExtractResult> {
    // 先抓取來源內容（同時得知哪些網址被擋），warnings 即使之後 API 失敗也要保留
    const { prompt, blockedUrls } = await buildSourceBlocks(sources);
    const warnings = blockedWarnings(blockedUrls);
    try {
      const userText =
        "以下是使用者貼上的參考資料，請擷取候選景點：\n\n" + prompt;

      // 多天、內容較長的行程需要較多時間分析，20 秒太短會提前中斷、整批退回內建示範景點
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 55000);
      let data: unknown;
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
          {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": this.apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
              contents: [{ role: "user", parts: [{ text: userText }] }],
              generationConfig: {
                responseMimeType: "application/json",
                responseSchema: GEMINI_SCHEMA,
                temperature: 0.2,
              },
            }),
          }
        );
        if (!res.ok) {
          throw new Error(`Gemini API 錯誤：HTTP ${res.status} ${await res.text().catch(() => "")}`);
        }
        data = await res.json();
      } finally {
        clearTimeout(timeout);
      }

      // Gemini 回傳結構：candidates[0].content.parts[0].text 是 JSON 字串
      const text = (
        data as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        }
      )?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error("Gemini 未回傳內容");

      const parsed = JSON.parse(text) as { attractions?: RecordedAttraction[] };
      const recorded = parsed.attractions ?? [];

      const seen = new Set<string>();
      const result: Attraction[] = [];
      for (const a of recorded) {
        if (!a?.name || seen.has(a.name)) continue;
        seen.add(a.name);
        const source = sources[a.sourceIndex] ?? sources[0];
        result.push({
          id: `attraction-${hashString(a.name + (source?.id ?? ""))}`,
          name: a.name,
          description: a.description ?? "",
          sourceId: source?.id ?? "",
          tags: Array.isArray(a.tags) ? a.tags : [],
          location:
            typeof a.lat === "number" && typeof a.lng === "number"
              ? { lat: a.lat, lng: a.lng }
              : undefined,
          day: typeof a.day === "number" && a.day > 0 ? a.day : undefined,
        });
      }

      if (result.length > 0) return { attractions: result, warnings };
      // Gemini 有回應但沒擷取到任何景點：明確告知使用者，避免誤以為下面是自己輸入的內容
      const fb = await this.fallback.extract(sources);
      return {
        attractions: fb.attractions,
        usedFallback: true,
        warnings: [
          ...warnings,
          "⚠️ Gemini 沒有從輸入內容中找到任何景點，以下為系統示範景點（並非你輸入的內容）。請確認貼上的文字夠具體，或换個說法再試一次。",
        ],
      };
    } catch (err) {
      console.error("[GeminiAttractionExtractor] 失敗，回退到模擬擷取：", err);
      const fb = await this.fallback.extract(sources);
      const reason = err instanceof Error ? err.message : String(err);
      const hint = reason.includes("429")
        ? "（免費額度可能已達每分鐘/每日上限，稍後再試即可）"
        : "";
      return {
        attractions: fb.attractions,
        usedFallback: true,
        warnings: [
          ...warnings,
          `⚠️ AI 擷取失敗，以下為系統示範景點（並非你輸入的內容）${hint}。錯誤訊息：${reason}`,
        ],
      };
    }
  }
}
