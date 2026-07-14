import { buildTicketPrompt } from "@/lib/travel-report";
import { ticketRecommender } from "@/lib/ticket-selector";
import { TicketRecommendRequest, TicketRecommendResponse } from "@/types/report";

/**
 * POST /api/tickets
 * 依國家/城市＋行程實際景點，推薦 KKday / Klook / ezTravel 類型的票券搜尋關鍵字。
 * 有 GEMINI_API_KEY 時會真的呼叫 Gemini 依景點分析；否則退回內建的國家關鍵字對照表。
 */
export async function POST(request: Request) {
  let body: TicketRecommendRequest;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "無效的 JSON" }, { status: 400 });
  }
  if (!body.country?.trim()) {
    return Response.json({ error: "請提供國家" }, { status: 400 });
  }

  const attractions = body.attractions ?? [];
  const { suggestions, warnings } = await ticketRecommender.recommend(body.country, body.city, attractions);
  const response: TicketRecommendResponse = {
    suggestions,
    promptUsed: buildTicketPrompt(body.country, body.city, attractions),
    warnings,
  };
  return Response.json(response);
}
