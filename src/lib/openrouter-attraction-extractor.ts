import { Attraction, ReferenceSource } from "@/types/attraction";
import {
  AttractionExtractor,
  ExtractResult,
  MockAttractionExtractor,
} from "@/lib/attraction-extractor";
import { blockedWarnings, buildSourceBlocks, hashString } from "@/lib/fetch-page";

/**
 * 用 OpenRouter 的免費模型擷取候選景點。
 *
 * 定位：Gemini 免費額度打滿（每分鐘/每日限流）時的第二道免費防線，
 * 不需另外辦信用卡——OpenRouter 註冊帳號即可拿到 API 金鑰，`:free` 結尾的模型不收費。
 * 跟 Gemini/Claude 版本同樣的模式：任何一步失敗都退回內建題庫的模擬擷取。
 */

// ":free" 結尾＝OpenRouter 不收費的模型；OpenRouter 會不定期調整免費模型陣容，
// 若這個 ID 之後失效，到 https://openrouter.ai/models?max_price=0 換一個現行的即可
const MODEL = "deepseek/deepseek-chat-v3-0324:free";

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
  "「參觀機場的某個景觀台/主題設施」等真正的觀光行為時才視為景點。\n\n" +
  '請只回傳 JSON（不要加 ```json 或其他文字），格式為：\n' +
  '{ "attractions": [ { "name": "...", "description": "...", "tags": ["..."], "lat": 0, "lng": 0, "sourceIndex": 0, "day": 0 } ] }';

interface RecordedAttraction {
  name: string;
  description: string;
  tags: string[];
  lat: number;
  lng: number;
  sourceIndex: number;
  day: number;
}

/** 有些免費模型不太守規矩，還是會包一層 ```json 圍欄，這裡順手剝掉 */
function stripCodeFence(text: string): string {
  const m = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return m ? m[1] : text;
}

export class OpenRouterAttractionExtractor implements AttractionExtractor {
  private fallback = new MockAttractionExtractor();

  constructor(private apiKey: string) {}

  async extract(sources: ReferenceSource[]): Promise<ExtractResult> {
    const { prompt, blockedUrls } = await buildSourceBlocks(sources);
    const warnings = blockedWarnings(blockedUrls);
    try {
      const userText = "以下是使用者貼上的參考資料，請擷取候選景點：\n\n" + prompt;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 55000);
      let data: unknown;
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: MODEL,
            temperature: 0.2,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: SYSTEM_INSTRUCTION },
              { role: "user", content: userText },
            ],
          }),
        });
        if (!res.ok) {
          throw new Error(`OpenRouter API 錯誤：HTTP ${res.status} ${await res.text().catch(() => "")}`);
        }
        data = await res.json();
      } finally {
        clearTimeout(timeout);
      }

      const text = (
        data as { choices?: { message?: { content?: string } }[] }
      )?.choices?.[0]?.message?.content;
      if (!text) throw new Error("OpenRouter 未回傳內容");

      const parsed = JSON.parse(stripCodeFence(text)) as { attractions?: RecordedAttraction[] };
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
      const fb = await this.fallback.extract(sources);
      return {
        attractions: fb.attractions,
        usedFallback: true,
        warnings: [
          ...warnings,
          "⚠️ OpenRouter 沒有從輸入內容中找到任何景點，以下為系統示範景點（並非你輸入的內容）。請確認貼上的文字夠具體，或换個說法再試一次。",
        ],
      };
    } catch (err) {
      console.error("[OpenRouterAttractionExtractor] 失敗，回退到模擬擷取：", err);
      const fb = await this.fallback.extract(sources);
      const reason = err instanceof Error ? err.message : String(err);
      const hint = reason.includes("429") || reason.toLowerCase().includes("rate")
        ? "（免費額度可能已達上限，稍後再試即可）"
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
