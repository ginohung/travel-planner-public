import { MockTicketRecommender, TicketRecommendResult, TicketRecommender } from "@/lib/travel-report";
import { GeminiTicketRecommender } from "@/lib/gemini-ticket-recommender";
import { OpenRouterTicketRecommender } from "@/lib/openrouter-ticket-recommender";

/**
 * 依金鑰組出實際可用的票券推薦供應商鏈（依序）：
 * 1. GEMINI_API_KEY     → 用 Gemini 依「行程實際景點」推薦真正貼合的關鍵字
 * 2. OPENROUTER_API_KEY → OpenRouter 免費模型（Gemini 額度打滿時的第二道免費防線）
 *
 * 跟景點擷取（src/lib/extractor.ts）同樣的容錯鏈模式：某供應商失敗時試下一個，
 * 而不是直接退回內建關鍵字表。
 */
function configuredRecommenders(): TicketRecommender[] {
  const chain: TicketRecommender[] = [];
  if (process.env.GEMINI_API_KEY) {
    chain.push(new GeminiTicketRecommender(process.env.GEMINI_API_KEY));
  }
  if (process.env.OPENROUTER_API_KEY) {
    chain.push(new OpenRouterTicketRecommender(process.env.OPENROUTER_API_KEY));
  }
  return chain;
}

class ChainedTicketRecommender implements TicketRecommender {
  private fallback = new MockTicketRecommender();

  constructor(private providers: TicketRecommender[]) {}

  async recommend(country: string, city: string | undefined, attractions: string[]): Promise<TicketRecommendResult> {
    let last: TicketRecommendResult | null = null;
    for (const provider of this.providers) {
      const result = await provider.recommend(country, city, attractions);
      if (!result.usedFallback) return result;
      last = result;
    }
    return last ?? this.fallback.recommend(country, city, attractions);
  }
}

const providers = configuredRecommenders();
export const ticketRecommender: TicketRecommender =
  providers.length > 0 ? new ChainedTicketRecommender(providers) : new MockTicketRecommender();
