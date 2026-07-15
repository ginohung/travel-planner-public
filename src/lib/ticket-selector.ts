import { MockTicketRecommender, TicketRecommendResult, TicketRecommender } from "@/lib/travel-report";
import { GeminiTicketRecommender } from "@/lib/gemini-ticket-recommender";
import { OpenRouterTicketRecommender } from "@/lib/openrouter-ticket-recommender";
import { UserApiKeys } from "@/lib/extractor";

/**
 * 依金鑰組出實際可用的票券推薦供應商鏈（依序，訪客自帶金鑰優先於伺服器環境變數）：
 * 1. Gemini     → 依「行程實際景點」推薦真正貼合的關鍵字
 * 2. OpenRouter → Gemini 額度打滿時的第二道免費防線
 *
 * 跟景點擷取（src/lib/extractor.ts）同樣的模式：每次請求重新組鏈，
 * 某供應商失敗時試下一個，而不是直接退回內建關鍵字表。
 */
function configuredRecommenders(userKeys?: UserApiKeys): TicketRecommender[] {
  const chain: TicketRecommender[] = [];
  const geminiKey = userKeys?.gemini || process.env.GEMINI_API_KEY;
  if (geminiKey) chain.push(new GeminiTicketRecommender(geminiKey));
  const openrouterKey = userKeys?.openrouter || process.env.OPENROUTER_API_KEY;
  if (openrouterKey) chain.push(new OpenRouterTicketRecommender(openrouterKey));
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

export function getTicketRecommender(userKeys?: UserApiKeys): TicketRecommender {
  const providers = configuredRecommenders(userKeys);
  return providers.length > 0 ? new ChainedTicketRecommender(providers) : new MockTicketRecommender();
}
