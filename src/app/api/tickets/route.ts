import { buildTicketPrompt, ticketRecommender } from "@/lib/travel-report";
import { TicketRecommendRequest, TicketRecommendResponse } from "@/types/report";

/**
 * POST /api/tickets
 * 依國家/城市推薦 KKday / Klook / ezTravel 類型的票券搜尋關鍵字。
 * 目前為模擬 AI，promptUsed 為之後接 Claude API 用的 Prompt 模板。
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

  const suggestions = await ticketRecommender.recommend(body.country, body.city);
  const response: TicketRecommendResponse = {
    suggestions,
    promptUsed: buildTicketPrompt(body.country, body.city),
  };
  return Response.json(response);
}
