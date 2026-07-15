import { TicketSuggestion } from "@/types/report";
import { MockTicketRecommender, TicketRecommendResult, TicketRecommender, buildTicketPrompt } from "@/lib/travel-report";

/**
 * 用 Google Gemini（免費方案）依「這趟行程實際會去的景點」推薦票券搜尋關鍵字。
 * 跟 gemini-attraction-extractor.ts 同樣的模式：任何一步失敗都退回內建的
 * 國家關鍵字對照表（MockTicketRecommender），並附上明確警告，不讓使用者誤以為
 * 退回的內容是根據他們行程分析出來的。
 */

const MODEL = "gemini-flash-latest";

const GEMINI_SCHEMA = {
  type: "OBJECT",
  properties: {
    suggestions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          category: { type: "STRING" },
          keywords: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["category", "keywords"],
      },
    },
  },
  required: ["suggestions"],
};

interface RecordedSuggestion {
  category: string;
  keywords: string[];
}

export class GeminiTicketRecommender implements TicketRecommender {
  private fallback = new MockTicketRecommender();

  constructor(private apiKey: string) {}

  async recommend(country: string, city: string | undefined, attractions: string[]): Promise<TicketRecommendResult> {
    const prompt = buildTicketPrompt(country, city, attractions);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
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
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: "application/json",
                responseSchema: GEMINI_SCHEMA,
                temperature: 0.3,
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

      const text = (
        data as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
      )?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error("Gemini 未回傳內容");

      const parsed = JSON.parse(text) as { suggestions?: RecordedSuggestion[] };
      const suggestions: TicketSuggestion[] = (parsed.suggestions ?? [])
        .filter((s) => s?.category && Array.isArray(s.keywords) && s.keywords.length > 0)
        .map((s) => ({ category: s.category, keywords: s.keywords }));

      if (suggestions.length > 0) return { suggestions };

      const fb = await this.fallback.recommend(country, city, attractions);
      return {
        suggestions: fb.suggestions,
        usedFallback: true,
        warnings: ["⚠️ Gemini 沒有推薦出任何票券關鍵字，以下為系統內建的通用建議（並非依你的行程分析）。"],
      };
    } catch (err) {
      console.error("[GeminiTicketRecommender] 失敗，回退到內建關鍵字：", err);
      const fb = await this.fallback.recommend(country, city, attractions);
      const reason = err instanceof Error ? err.message : String(err);
      const hint = reason.includes("429")
        ? "（免費額度可能已達每分鐘/每日上限，稍後再試即可）"
        : "";
      return {
        suggestions: fb.suggestions,
        usedFallback: true,
        warnings: [`⚠️ AI 票券推薦失敗，以下為系統內建的通用建議（並非依你的行程分析）${hint}。錯誤訊息：${reason}`],
      };
    }
  }
}
