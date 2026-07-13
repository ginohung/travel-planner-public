import Link from "next/link";
import ItineraryPlanner from "@/components/ItineraryPlanner";

export const metadata = {
  title: "行程規劃 | AI 旅遊計畫與投票分析系統",
};

export default function PlanPage() {
  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-zinc-950">
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <header className="mb-8">
          <nav className="mb-4 flex gap-4 text-sm">
            <Link href="/" className="text-sky-600 hover:underline dark:text-sky-400">
              ← 🧳 建立旅程
            </Link>
            <Link href="/budget" className="text-sky-600 hover:underline dark:text-sky-400">
              💰 費用計算 →
            </Link>
            <Link href="/report" className="text-sky-600 hover:underline dark:text-sky-400">
              📄 旅行報告 →
            </Link>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            🗺️ 行程規劃
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            依每天貼上行程文字，AI 自動分析景點距離、交通方式、來回航班與住宿／午晚餐時間，產生後可自行調整順序。
          </p>
        </header>
        <ItineraryPlanner />
      </main>
    </div>
  );
}
