import Anthropic from "@anthropic-ai/sdk";
import { Attraction, ReferenceSource } from "@/types/attraction";
import {
  AttractionExtractor,
  ExtractResult,
  MockAttractionExtractor,
} from "@/lib/attraction-extractor";
import { blockedWarnings, buildSourceBlocks, hashString } from "@/lib/fetch-page";

/**
 * 真正呼叫 Claude API 的景點擷取器。
 *
 * 做法：
 * 1. 對每一筆「網址」來源，先在伺服器端抓取頁面內容並轉成純文字。
 * 2. 把所有來源（網址內容＋純文字）交給 Claude，用「強制工具呼叫」
 *    要求它回傳結構化的候選景點（名稱、描述、標籤、經緯度）。
 * 3. 任何一步失敗（沒金鑰、抓取失敗、API 出錯）都回退到 MockAttractionExtractor，
 *    確保前端流程永遠不中斷。
 */

const MODEL = "claude-haiku-4-5"; // 省成本；想要更強的擷取可改用 "claude-sonnet-5" 或 "claude-opus-4-8"

/** 給 Claude 的工具 schema：要它以此格式回傳景點清單 */
const RECORD_TOOL: Anthropic.Tool = {
  name: "record_attractions",
  description: "記錄從使用者提供的參考資料中擷取出的候選旅遊景點清單",
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      attractions: {
        type: "array",
        description: "候選景點清單（依參考資料實際提到的景點）",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            name: { type: "string", description: "景點的正式中文名稱" },
            description: { type: "string", description: "一句話介紹（繁體中文，30 字內）" },
            tags: {
              type: "array",
              description: "2–4 個分類標籤，例如 美食、海景、親子、門票",
              items: { type: "string" },
            },
            lat: { type: "number", description: "緯度（十進位）" },
            lng: { type: "number", description: "經度（十進位）" },
            sourceIndex: {
              type: "integer",
              description: "此景點來自第幾筆參考來源（從 0 開始）",
            },
            day: {
              type: "integer",
              description:
                "參考資料若標示此景點在第幾天造訪就填（從 1 開始，例如「第一天/Day 1」）；沒標示填 0",
            },
          },
          required: ["name", "description", "tags", "lat", "lng", "sourceIndex", "day"],
        },
      },
    },
    required: ["attractions"],
  },
};

interface RecordedAttraction {
  name: string;
  description: string;
  tags: string[];
  lat: number;
  lng: number;
  sourceIndex: number;
  day: number;
}

export class ClaudeAttractionExtractor implements AttractionExtractor {
  private client: Anthropic;
  private fallback = new MockAttractionExtractor();

  constructor() {
    // 讀取 ANTHROPIC_API_KEY（或 ant auth 設定的憑證）
    this.client = new Anthropic();
  }

  async extract(sources: ReferenceSource[]): Promise<ExtractResult> {
    // 先抓取來源內容（同時得知哪些網址被擋），warnings 即使之後 API 失敗也保留
    const { prompt: blocks, blockedUrls } = await buildSourceBlocks(sources);
    const warnings = blockedWarnings(blockedUrls);
    try {
      // 呼叫 Claude，強制以工具格式回傳結構化景點
      const message = await this.client.messages.create({
        model: MODEL,
        max_tokens: 4096,
        system:
          "你是專業的旅遊規劃助理。請只根據使用者提供的參考資料，擷取其中實際提到、" +
          "或該連結明確涉及的旅遊景點，整理成候選清單。務必：\n" +
          "1. 只列出參考資料真正相關的景點，不要虛構、不要塞入其他地區的知名景點。\n" +
          "2. 每個景點填入真實的經緯度座標（供路線規劃使用）。\n" +
          "3. 名稱、描述、標籤都用繁體中文。\n" +
          "4. 若某筆來源是旅行社的行程／套裝頁，請拆出該行程會造訪的各個景點。\n" +
          "5. 絕對不要把「機場入境」「機場離境」「入境」「離境」「登機」「回程」「飯店」「旅館」" +
          "這類表示行程本身出發／返回機場或當晚住宿飯店的字樣當成景點列出來——這些是行程的起訖點，" +
          "系統會用航班與住宿資料另外處理，不需要（也不應該）出現在景點清單裡。只有當文字明確描述" +
          "「參觀機場的某個景觀台/主題設施」等真正的觀光行為時才視為景點。",
        tools: [RECORD_TOOL],
        tool_choice: { type: "tool", name: "record_attractions" },
        messages: [
          {
            role: "user",
            content:
              "以下是使用者貼上的參考資料，請擷取候選景點：\n\n" + blocks,
          },
        ],
      });

      // 3. 讀取工具呼叫的結構化結果
      const toolUse = message.content.find((b) => b.type === "tool_use");
      if (!toolUse || toolUse.type !== "tool_use") {
        throw new Error("Claude 未回傳結構化結果");
      }
      const recorded = (toolUse.input as { attractions?: RecordedAttraction[] }).attractions ?? [];

      const seen = new Set<string>();
      const result: Attraction[] = [];
      for (const a of recorded) {
        if (!a.name || seen.has(a.name)) continue;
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

      // 若 Claude 沒抓到任何景點，回退到模擬結果，並明確告知使用者
      if (result.length > 0) return { attractions: result, warnings };
      const fb = await this.fallback.extract(sources);
      return {
        attractions: fb.attractions,
        usedFallback: true,
        warnings: [
          ...warnings,
          "⚠️ Claude 沒有從輸入內容中找到任何景點，以下為系統示範景點（並非你輸入的內容）。請確認貼上的文字夠具體，或换個說法再試一次。",
        ],
      };
    } catch (err) {
      console.error("[ClaudeAttractionExtractor] 失敗，回退到模擬擷取：", err);
      const fb = await this.fallback.extract(sources);
      const reason = err instanceof Error ? err.message : String(err);
      const hint = reason.includes("429") || reason.toLowerCase().includes("rate")
        ? "（額度或速率限制，稍後再試即可）"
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
