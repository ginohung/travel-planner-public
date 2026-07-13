"use client";

import { useMemo, useState } from "react";
import { GROUP_TYPE_LABELS, GroupType, TravelerGroup } from "@/types/trip";
import { useReportStore } from "@/stores/reportStore";

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 " +
  "focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200 " +
  "dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-sky-900";

const labelClass = "mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300";

function SectionCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/50">
      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{title}</h2>
      {hint && <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

let groupSeq = 0;
function newGroup(): TravelerGroup {
  groupSeq += 1;
  return { id: `group-${Date.now()}-${groupSeq}`, label: "", type: "couple", memberCount: 2 };
}

/**
 * 建立旅程：只收集會真正被下游頁面用到的基本資訊（國家/天數/夜數/同行群組），
 * 住宿房型與航班時段偏好留到「費用拆帳」頁再選——那邊的選擇才會直接影響金額。
 */
export default function CreateTripForm() {
  const [title, setTitle] = useState("");
  const [country, setCountry] = useState("");
  const [days, setDays] = useState(5);
  const [nights, setNights] = useState(4);
  const [groups, setGroups] = useState<TravelerGroup[]>([newGroup()]);
  const [submitted, setSubmitted] = useState(false);

  const totalPeople = useMemo(
    () => groups.reduce((sum, g) => sum + (g.memberCount || 0), 0),
    [groups]
  );

  function updateGroup(id: string, patch: Partial<TravelerGroup>) {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    useReportStore.getState().setTripBasics({ country, days, nights, groups });
    setSubmitted(true);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <SectionCard title="🌏 旅遊基本資訊">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelClass}>旅程名稱</label>
            <input
              className={inputClass}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：2026 沖繩家族旅行"
              required
            />
          </div>
          <div>
            <label className={labelClass}>目的地國家</label>
            <input
              className={inputClass}
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="例如：日本"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>天數（天）</label>
              <input
                type="number"
                min={1}
                className={inputClass}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <label className={labelClass}>夜數（夜）</label>
              <input
                type="number"
                min={0}
                className={inputClass}
                value={nights}
                onChange={(e) => setNights(Number(e.target.value))}
                required
              />
            </div>
          </div>
        </div>

        {/* 同行群組 */}
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <label className={labelClass}>同行群組（費用拆分單位）</label>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">
              總人數：<strong className="text-sky-600 dark:text-sky-400">{totalPeople}</strong> 人
            </span>
          </div>
          <div className="flex flex-col gap-3">
            {groups.map((g, i) => (
              <div
                key={g.id}
                className="flex flex-wrap items-end gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="min-w-40 flex-1">
                  <label className={labelClass}>群組名稱</label>
                  <input
                    className={inputClass}
                    value={g.label}
                    onChange={(e) => updateGroup(g.id, { label: e.target.value })}
                    placeholder={`例如：群組 ${i + 1}（小明夫妻）`}
                    required
                  />
                </div>
                <div className="w-28">
                  <label className={labelClass}>類型</label>
                  <select
                    className={inputClass}
                    value={g.type}
                    onChange={(e) => updateGroup(g.id, { type: e.target.value as GroupType })}
                  >
                    {(Object.keys(GROUP_TYPE_LABELS) as GroupType[]).map((t) => (
                      <option key={t} value={t}>
                        {GROUP_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-24">
                  <label className={labelClass}>人數</label>
                  <input
                    type="number"
                    min={1}
                    className={inputClass}
                    value={g.memberCount}
                    onChange={(e) => updateGroup(g.id, { memberCount: Number(e.target.value) })}
                    required
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setGroups((prev) => prev.filter((x) => x.id !== g.id))}
                  disabled={groups.length === 1}
                  className="rounded-lg px-3 py-2 text-sm text-red-500 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-red-950"
                >
                  移除
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setGroups((prev) => [...prev, newGroup()])}
            className="mt-3 rounded-lg border border-dashed border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:border-sky-400 hover:text-sky-600 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-sky-600 dark:hover:text-sky-400"
          >
            ＋ 新增群組
          </button>
        </div>
      </SectionCard>

      <button
        type="submit"
        className="rounded-xl bg-sky-600 px-6 py-3 text-sm font-semibold text-white shadow hover:bg-sky-500 active:bg-sky-700"
      >
        建立旅程
      </button>

      {submitted && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm dark:border-emerald-800 dark:bg-emerald-950">
          <p className="font-semibold text-emerald-700 dark:text-emerald-300">
            ✅ 旅程資料已建立，國家/天數/同行群組已帶入「行程規劃」與「費用拆帳」頁
          </p>
        </div>
      )}
    </form>
  );
}
