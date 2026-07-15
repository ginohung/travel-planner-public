import { incrementViews } from "@/lib/stats-store";

/** POST /api/stats/view：瀏覽次數 +1（每次造訪網站呼叫一次） */
export async function POST() {
  try {
    const stats = await incrementViews();
    return Response.json(stats);
  } catch (err) {
    console.error("[api/stats/view] 更新失敗：", err);
    return Response.json({ views: 0, likes: 0, shares: 0, configured: false });
  }
}
