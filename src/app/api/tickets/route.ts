import { buildTicketPrompt } from "@/lib/travel-report";
import { getTicketRecommender } from "@/lib/ticket-selector";
import { TicketRecommendRequest, TicketRecommendResponse } from "@/types/report";

/**
 * POST /api/tickets
 * 依國家/城市＋行程實際景點，推薦 KKday / Klook / ezTravel 類型的票券搜尋關鍵字。
 * 訪客可透過 x-user-gemini-key / x-user-openrouter-key 標頭自帶金鑰（BYOK），
 * 這次請求才用、不落地儲存；沒帶就用伺服器自己的環境變數，都沒有就退回內建的國家關鍵字對照表。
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

  const recommender = getTicketRecommender({
    gemini: request.headers.get("x-user-gemini-key") || undefined,
    openrouter: request.headers.get("x-user-openrouter-key") || undefined,
  });
  const attractions = body.attractions ?? [];
  const { suggestions, warnings } = await recommender.recommend(body.country, body.city, attractions);
  const response: TicketRecommendResponse = {
    suggestions,
    promptUsed: buildTicketPrompt(body.country, body.city, attractions),
    warnings,
  };
  return Response.json(response);
}
