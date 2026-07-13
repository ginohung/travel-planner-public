import Link from "next/link";
import BudgetDashboard from "@/components/BudgetDashboard";

export const metadata = {
  title: "費用計算與拆帳 | AI 旅遊計畫與投票分析系統",
};

export default function BudgetPage() {
  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-zinc-950">
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <header className="mb-8">
          <nav className="mb-4 flex gap-4 text-sm">
            <Link href="/" className="text-sky-600 hover:underline dark:text-sky-400">
              ← 🧳 建立旅程
            </Link>
            <Link href="/plan" className="text-sky-600 hover:underline dark:text-sky-400">
              🗺️ 行程規劃
            </Link>
            <Link href="/report" className="text-sky-600 hover:underline dark:text-sky-400">
              📄 旅行報告 →
            </Link>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            💰 費用計算與拆帳
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            機票、住宿、交通三大費用即時試算，並拆分成單人 / 2 人 / 全團金額。
          </p>
        </header>
        <BudgetDashboard />
      </main>
    </div>
  );
}
