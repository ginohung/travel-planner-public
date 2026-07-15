/**
 * 網站累計數據（瀏覽次數／讚／分享次數）—— 用 Upstash Redis 的 REST API 存，
 * 純 fetch 呼叫不用額外裝 SDK（跟這個專案呼叫 Gemini/OpenRouter 的風格一致）。
 *
 * Vercel 的 serverless function 每次呼叫可能落在不同、無狀態的執行環境，
 * 記憶體變數不會跨請求累積，所以計數一定要外部儲存才能真正持久。
 *
 * 沒設定 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN 時，所有操作都回傳 0，
 * 前端會顯示「尚未啟用」而不是報錯——不影響網站其他功能運作。
 */

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

export const statsConfigured = Boolean(REDIS_URL && REDIS_TOKEN);

export interface SiteStats {
  views: number;
  likes: number;
  shares: number;
  configured: boolean;
}

type RedisCommand = (string | number)[];

/** 送一批 Redis 指令（pipeline），依序回傳每個指令的 result */
async function pipeline(commands: RedisCommand[]): Promise<number[]> {
  if (!REDIS_URL || !REDIS_TOKEN) return commands.map(() => 0);
  const res = await fetch(`${REDIS_URL}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Upstash 錯誤：HTTP ${res.status} ${await res.text().catch(() => "")}`);
  }
  const data = (await res.json()) as { result: number }[];
  return data.map((d) => Number(d.result) || 0);
}

const KEYS = {
  views: "site:views",
  likes: "site:likes",
  shares: "site:shares",
};

/** 讀目前累計數字，不異動任何值 */
export async function readStats(): Promise<SiteStats> {
  if (!statsConfigured) return { views: 0, likes: 0, shares: 0, configured: false };
  const [views, likes, shares] = await pipeline([
    ["GET", KEYS.views],
    ["GET", KEYS.likes],
    ["GET", KEYS.shares],
  ]);
  return { views, likes, shares, configured: true };
}

/** 瀏覽次數 +1，回傳異動後的三個累計數字 */
export async function incrementViews(): Promise<SiteStats> {
  if (!statsConfigured) return { views: 0, likes: 0, shares: 0, configured: false };
  const [views, likes, shares] = await pipeline([
    ["INCR", KEYS.views],
    ["GET", KEYS.likes],
    ["GET", KEYS.shares],
  ]);
  return { views, likes, shares, configured: true };
}

/** 分享次數 +1 */
export async function incrementShares(): Promise<SiteStats> {
  if (!statsConfigured) return { views: 0, likes: 0, shares: 0, configured: false };
  const [views, likes, shares] = await pipeline([
    ["GET", KEYS.views],
    ["GET", KEYS.likes],
    ["INCR", KEYS.shares],
  ]);
  return { views, likes, shares, configured: true };
}

/** 讚 +1 或 -1（liked=true 表示這次是「按讚」，false 是「取消讚」） */
export async function adjustLikes(liked: boolean): Promise<SiteStats> {
  if (!statsConfigured) return { views: 0, likes: 0, shares: 0, configured: false };
  const [views, likes, shares] = await pipeline([
    ["GET", KEYS.views],
    [liked ? "INCR" : "DECR", KEYS.likes],
    ["GET", KEYS.shares],
  ]);
  return { views, likes: Math.max(0, likes), shares, configured: true };
}
