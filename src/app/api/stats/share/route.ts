import { incrementShares } from "@/lib/stats-store";

/** POST /api/stats/share：分享次數 +1（按下分享按鈕時呼叫） */
export async function POST() {
  try {
    const stats = await incrementShares();
    return Response.json(stats);
  } catch (err) {
    console.error("[api/stats/share] 更新失敗：", err);
    return Response.json({ views: 0, likes: 0, shares: 0, configured: false });
  }
}
