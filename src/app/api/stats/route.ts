import { readStats } from "@/lib/stats-store";

/** GET /api/stats：讀目前的瀏覽/讚/分享累計數字，不異動任何值 */
export async function GET() {
  try {
    const stats = await readStats();
    return Response.json(stats);
  } catch (err) {
    console.error("[api/stats] 讀取失敗：", err);
    return Response.json({ views: 0, likes: 0, shares: 0, configured: false });
  }
}
