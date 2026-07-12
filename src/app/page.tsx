import Link from "next/link";
import CreateTripForm from "@/components/CreateTripForm";

export default function Home() {
  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-zinc-950">
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <header className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            🧳 建立新旅程
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            填寫旅遊基本資訊、住宿需求與航班偏好，之後可安排每日行程與拆分費用。
          </p>
          <nav className="mt-3 flex gap-3">
            <Link
              href="/plan"
              className="inline-block rounded-lg border border-sky-300 px-4 py-2 text-sm font-medium text-sky-600 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-400 dark:hover:bg-sky-950"
            >
              🗺️ 行程規劃 →
            </Link>
            <Link
              href="/budget"
              className="inline-block rounded-lg border border-sky-300 px-4 py-2 text-sm font-medium text-sky-600 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-400 dark:hover:bg-sky-950"
            >
              💰 費用計算與拆帳 →
            </Link>
            <Link
              href="/report"
              className="inline-block rounded-lg border border-sky-300 px-4 py-2 text-sm font-medium text-sky-600 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-400 dark:hover:bg-sky-950"
            >
              📄 旅行報告 →
            </Link>
          </nav>
        </header>
        <CreateTripForm />
      </main>
    </div>
  );
}
