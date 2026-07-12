import { attractionExtractor } from "@/lib/extractor";
import {
  ExtractAttractionsRequest,
  ExtractAttractionsResponse,
} from "@/types/attraction";

/**
 * POST /api/attractions
 * 將發起人貼上的參考來源（URL / 文字）轉換成候選景點清單。
 * 目前由 MockAttractionExtractor 模擬，之後替換成真正的 AI 呼叫。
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

  const { attractions, warnings } = await attractionExtractor.extract(body.sources);
  const response: ExtractAttractionsResponse = { attractions, warnings };
  return Response.json(response);
}
