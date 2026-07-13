import Link from "next/link";
import ReportView from "@/components/ReportView";

export const metadata = {
  title: "旅行報告 | AI 旅遊計畫與投票分析系統",
};

export default function ReportPage() {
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
            <Link href="/budget" className="text-sky-600 hover:underline dark:text-sky-400">
              💰 費用計算
            </Link>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            📄 旅行報告與匯出
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            彙整每日行程表、拆帳明細與旅遊須知，一鍵匯出 A4 PDF。
          </p>
        </header>
        <ReportView />
      </main>
    </div>
  );
}
