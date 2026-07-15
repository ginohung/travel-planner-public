import { adjustLikes } from "@/lib/stats-store";

/** POST /api/stats/like：body { liked: boolean }，true 是按讚（+1）、false 是取消讚（-1） */
export async function POST(request: Request) {
  let body: { liked?: boolean };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "無效的 JSON" }, { status: 400 });
  }
  try {
    const stats = await adjustLikes(Boolean(body.liked));
    return Response.json(stats);
  } catch (err) {
    console.error("[api/stats/like] 更新失敗：", err);
    return Response.json({ views: 0, likes: 0, shares: 0, configured: false });
  }
}
