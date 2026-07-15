"use client";

import { useState } from "react";
import { useReportStore } from "@/stores/reportStore";

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 " +
  "focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200 " +
  "dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-sky-900";

/**
 * 訪客自帶 AI API 金鑰（BYOK）：填了就用自己的額度分析行程／推薦票券，
 * 不吃這個公開網站的公用配額。金鑰只存這台瀏覽器的 localStorage，
 * 送出分析請求時才會經伺服器轉發給對應的 AI 服務（見 src/lib/extractor.ts、
 * src/lib/ticket-selector.ts），伺服器不落地記錄或儲存。
 */
export default function ApiKeySettings() {
  const userApiKeys = useReportStore((s) => s.userApiKeys);
  const setUserApiKeys = useReportStore((s) => s.setUserApiKeys);
  const [open, setOpen] = useState(false);

  const hasAnyKey = Boolean(userApiKeys.gemini || userApiKeys.openrouter);

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900/50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between text-left font-medium text-zinc-800 dark:text-zinc-200"
      >
        <span>
          🔑 使用自己的 AI API Key（選填{hasAnyKey ? "・已設定" : ""}）
        </span>
        <span className="text-xs text-zinc-400">{open ? "收合 ▲" : "展開 ▼"}</span>
      </button>
      {open && (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            填了就會用你自己的額度做 AI 分析／推薦，不吃這個網站的公用配額；金鑰只存在你這台瀏覽器，
            送出分析請求時才會經我們的伺服器轉發給對應的 AI 服務，不會被記錄或儲存。不填也能用，
            只是會退回內建的示範資料。
          </p>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Gemini API Key（
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-600 hover:underline dark:text-sky-400"
              >
                aistudio.google.com
              </a>
              ，免費、免信用卡）
            </label>
            <input
              type="password"
              autoComplete="off"
              className={inputClass}
              value={userApiKeys.gemini}
              onChange={(e) => setUserApiKeys({ gemini: e.target.value })}
              placeholder="貼上你的 Gemini API Key"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              OpenRouter API Key（
              <a
                href="https://openrouter.ai/keys"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-600 hover:underline dark:text-sky-400"
              >
                openrouter.ai/keys
              </a>
              ，免費模型不用付費，Gemini 額度用完時的備援）
            </label>
            <input
              type="password"
              autoComplete="off"
              className={inputClass}
              value={userApiKeys.openrouter}
              onChange={(e) => setUserApiKeys({ openrouter: e.target.value })}
              placeholder="貼上你的 OpenRouter API Key"
            />
          </div>
        </div>
      )}
    </div>
  );
}
