import { TicketSuggestion } from "@/types/report";
import { MockTicketRecommender, TicketRecommendResult, TicketRecommender, buildTicketPrompt } from "@/lib/travel-report";

/**
 * 用 OpenRouter 的免費模型依「這趟行程實際會去的景點」推薦票券搜尋關鍵字。
 * 定位跟 openrouter-attraction-extractor.ts 一樣：Gemini 額度打滿時的第二道免費防線。
 */

const MODEL = "deepseek/deepseek-chat-v3-0324:free";

interface RecordedSuggestion {
  category: string;
  keywords: string[];
}

function stripCodeFence(text: string): string {
  const m = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return m ? m[1] : text;
}

export class OpenRouterTicketRecommender implements TicketRecommender {
  private fallback = new MockTicketRecommender();

  constructor(private apiKey: string) {}

  async recommend(country: string, city: string | undefined, attractions: string[]): Promise<TicketRecommendResult> {
    const prompt = buildTicketPrompt(country, city, attractions);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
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
            temperature: 0.3,
            response_format: { type: "json_object" },
            messages: [{ role: "user", content: prompt + "\n\n（請只回傳 JSON，不要加 ```json 圍欄或其他文字）" }],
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

      const parsed = JSON.parse(stripCodeFence(text)) as { suggestions?: RecordedSuggestion[] };
      const suggestions: TicketSuggestion[] = (parsed.suggestions ?? [])
        .filter((s) => s?.category && Array.isArray(s.keywords) && s.keywords.length > 0)
        .map((s) => ({ category: s.category, keywords: s.keywords }));

      if (suggestions.length > 0) return { suggestions };

      const fb = await this.fallback.recommend(country, city, attractions);
      return {
        suggestions: fb.suggestions,
        usedFallback: true,
        warnings: ["⚠️ OpenRouter 沒有推薦出任何票券關鍵字，以下為系統內建的通用建議（並非依你的行程分析）。"],
      };
    } catch (err) {
      console.error("[OpenRouterTicketRecommender] 失敗，回退到內建關鍵字：", err);
      const fb = await this.fallback.recommend(country, city, attractions);
      const reason = err instanceof Error ? err.message : String(err);
      const hint = reason.includes("429") || reason.toLowerCase().includes("rate")
        ? "（免費額度可能已達上限，稍後再試即可）"
        : "";
      return {
        suggestions: fb.suggestions,
        usedFallback: true,
        warnings: [`⚠️ AI 票券推薦失敗，以下為系統內建的通用建議（並非依你的行程分析）${hint}。錯誤訊息：${reason}`],
      };
    }
  }
}
