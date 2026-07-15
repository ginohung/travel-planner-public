import { getAttractionExtractor } from "@/lib/extractor";
import {
  ExtractAttractionsRequest,
  ExtractAttractionsResponse,
} from "@/types/attraction";

/**
 * POST /api/attractions
 * 將發起人貼上的參考來源（URL / 文字）轉換成候選景點清單。
 * 訪客可透過 x-user-gemini-key / x-user-openrouter-key 標頭自帶金鑰（BYOK），
 * 這次請求才用、不落地儲存；沒帶就用伺服器自己的環境變數，都沒有就用模擬資料。
 */
export async function POST(request: Request) {
  let body: ExtractAttractionsRequest;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "無效的 JSON" }, { status: 400 });
  }

  if (!Array.isArray(body.sources) || body.sources.length === 0) {
    return Response.json({ error: "至少需要一筆參考來源" }, { status: 400 });
  }

  const extractor = getAttractionExtractor({
    gemini: request.headers.get("x-user-gemini-key") || undefined,
    openrouter: request.headers.get("x-user-openrouter-key") || undefined,
  });
  const { attractions, warnings } = await extractor.extract(body.sources);
  const response: ExtractAttractionsResponse = { attractions, warnings };
  return Response.json(response);
}
