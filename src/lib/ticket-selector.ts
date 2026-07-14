import { MockTicketRecommender, TicketRecommender } from "@/lib/travel-report";
import { GeminiTicketRecommender } from "@/lib/gemini-ticket-recommender";

/**
 * 目前使用的票券推薦實作，依金鑰自動選擇：
 * 1. GEMINI_API_KEY → 用 Gemini 依「行程實際景點」推薦真正貼合的關鍵字
 * 2. 沒有 → 內建的國家關鍵字對照表（不貼合實際行程，但免費、不需金鑰）
 */
function selectTicketRecommender(): TicketRecommender {
  if (process.env.GEMINI_API_KEY) {
    return new GeminiTicketRecommender(process.env.GEMINI_API_KEY);
  }
  return new MockTicketRecommender();
}

export const ticketRecommender: TicketRecommender = selectTicketRecommender();
