"use client";

import { useEffect, useState } from "react";

interface Stats {
  views: number;
  likes: number;
  shares: number;
  configured: boolean;
}

const VIEW_COUNTED_KEY = "site-view-counted"; // sessionStorage：同一頁籤只算一次瀏覽
const LIKED_KEY = "site-liked"; // localStorage：這台瀏覽器按過讚了沒

function formatCount(n: number): string {
  return n.toLocaleString("zh-TW");
}

/**
 * 網站累計數據：瀏覽次數／讚／分享，資料存在 Upstash Redis（見 src/lib/stats-store.ts）。
 * 放在 root layout，所有頁面共用同一份累計數字。
 */
export default function SiteStats() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [liked, setLiked] = useState(false);
  const [shareHint, setShareHint] = useState<string | null>(null);

  useEffect(() => {
    setLiked(localStorage.getItem(LIKED_KEY) === "1");

    const alreadyCounted = sessionStorage.getItem(VIEW_COUNTED_KEY) === "1";
    const req = alreadyCounted
      ? fetch("/api/stats")
      : fetch("/api/stats/view", { method: "POST" });

    req
      .then((r) => r.json())
      .then((data: Stats) => {
        setStats(data);
        if (!alreadyCounted) sessionStorage.setItem(VIEW_COUNTED_KEY, "1");
      })
      .catch(() => {});
  }, []);

  async function handleLike() {
    const nextLiked = !liked;
    setLiked(nextLiked);
    localStorage.setItem(LIKED_KEY, nextLiked ? "1" : "0");
    // 樂觀更新，等伺服器回應再校正成真正的累計值
    setStats((s) => (s ? { ...s, likes: Math.max(0, s.likes + (nextLiked ? 1 : -1)) } : s));
    try {
      const res = await fetch("/api/stats/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liked: nextLiked }),
      });
      const data: Stats = await res.json();
      setStats(data);
    } catch {
      // 失敗就沿用樂觀更新的畫面，下次重新整理會自動校正
    }
  }

  async function handleShare() {
    const url = window.location.origin;
    const shareData = { title: "旅計畫", text: "多人出遊的行程規劃、費用拆帳與 PDF 報告工具", url };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(url);
        setShareHint("已複製連結");
        setTimeout(() => setShareHint(null), 2000);
      }
      const res = await fetch("/api/stats/share", { method: "POST" });
      const data: Stats = await res.json();
      setStats(data);
    } catch {
      // 使用者取消分享（navigator.share 被取消會 reject）就什麼都不做
    }
  }

  if (!stats) return null;

  return (
    <div className="flex items-center justify-center gap-4 py-4 text-xs text-zinc-500 dark:text-zinc-400">
      <span className="flex items-center gap-1" title="累計瀏覽次數">
        👀 {formatCount(stats.views)} 次瀏覽
      </span>
      <button
        type="button"
        onClick={handleLike}
        className="flex items-center gap-1 rounded-full border border-zinc-200 px-2.5 py-1 transition hover:border-rose-300 hover:text-rose-500 dark:border-zinc-700 dark:hover:border-rose-800"
      >
        {liked ? "❤️" : "🤍"} {formatCount(stats.likes)}
      </button>
      <button
        type="button"
        onClick={handleShare}
        className="relative flex items-center gap-1 rounded-full border border-zinc-200 px-2.5 py-1 transition hover:border-sky-300 hover:text-sky-600 dark:border-zinc-700 dark:hover:border-sky-800"
      >
        🔗 分享 {formatCount(stats.shares)}
        {shareHint && (
          <span className="absolute -top-7 left-1/2 -translate-x-1/2 rounded bg-zinc-800 px-2 py-1 text-[10px] whitespace-nowrap text-white dark:bg-zinc-100 dark:text-zinc-900">
            {shareHint}
          </span>
        )}
      </button>
    </div>
  );
}
