import { travelInfoProvider } from "@/lib/travel-report";
import { TravelInfoRequest, TravelInfoResponse } from "@/types/report";

/**
 * POST /api/travel-info
 * 依國家（與出發月份）回傳貼心旅遊須知：
 * 匯率、天氣、簽證、穿著、藥物與文件清單。
 */
export async function POST(request: Request) {
  let body: TravelInfoRequest;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "無效的 JSON" }, { status: 400 });
  }
  if (!body.country?.trim()) {
    return Response.json({ error: "請提供國家" }, { status: 400 });
  }

  const month = body.month ?? new Date().getMonth() + 1;
  const info = await travelInfoProvider.getInfo(body.country, month);
  const response: TravelInfoResponse = { info };
  return Response.json(response);
}
