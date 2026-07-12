"use client";

import { useMemo, useState } from "react";
import {
  bedCapacity,
  CreateTripInput,
  FLIGHT_PRESETS,
  FlightPresetKey,
  formatHour,
  GROUP_TYPE_LABELS,
  GroupType,
  TimeRange,
  TravelerGroup,
} from "@/types/trip";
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

/** 群組小標題（住宿 / 航班區塊內重複使用） */
function GroupHeading({ group, index }: { group: GroupPlanState; index: number }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
        群組 {index + 1}
      </span>
      <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
        {group.label || "（未命名）"}
      </span>
      <span className="text-xs text-zinc-500 dark:text-zinc-400">
        {GROUP_TYPE_LABELS[group.type]} · {group.memberCount} 人
      </span>
    </div>
  );
}

/** 雙滑桿時段選擇（0–24 整點） */
function DualRangeSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: TimeRange;
  onChange: (next: TimeRange) => void;
}) {
  const pct = (h: number) => (h / 24) * 100;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm text-zinc-600 dark:text-zinc-400">{label}</span>
        <span className="text-sm font-semibold text-sky-600 dark:text-sky-400">
          {formatHour(value.startHour)} – {formatHour(value.endHour)}
        </span>
      </div>
      <div className="dual-range relative h-6">
        <div className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-zinc-200 dark:bg-zinc-700" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-sky-500"
          style={{
            left: `${pct(value.startHour)}%`,
            width: `${pct(value.endHour) - pct(value.startHour)}%`,
          }}
        />
        <input
          type="range"
          min={0}
          max={24}
          step={1}
          value={value.startHour}
          aria-label={`${label}（最早）`}
          onChange={(e) =>
            onChange({ ...value, startHour: Math.min(Number(e.target.value), value.endHour - 1) })
          }
        />
        <input
          type="range"
          min={0}
          max={24}
          step={1}
          value={value.endHour}
          aria-label={`${label}（最晚）`}
          onChange={(e) =>
            onChange({ ...value, endHour: Math.max(Number(e.target.value), value.startHour + 1) })
          }
        />
      </div>
      <div className="flex justify-between text-[10px] text-zinc-400 dark:text-zinc-500">
        <span>00:00</span>
        <span>06:00</span>
        <span>12:00</span>
        <span>18:00</span>
        <span>24:00</span>
      </div>
    </div>
  );
}

/** 表單內部狀態：一個群組 = 基本資料 + 住宿需求 + 航班時段（送出時再拆成正規化結構） */
interface GroupPlanState extends TravelerGroup {
  roomCount: number;
  doubleBeds: number;
  singleBeds: number;
  outbound: TimeRange;
  inbound: TimeRange;
}

let groupSeq = 0;
function newGroup(): GroupPlanState {
  groupSeq += 1;
  const preset = FLIGHT_PRESETS["early-out-late-back"];
  return {
    id: `group-${Date.now()}-${groupSeq}`,
    label: "",
    type: "couple",
    memberCount: 2,
    roomCount: 1,
    doubleBeds: 1,
    singleBeds: 0,
    outbound: { ...preset.outbound },
    inbound: { ...preset.inbound },
  };
}

function sameRange(a: TimeRange, b: TimeRange) {
  return a.startHour === b.startHour && a.endHour === b.endHour;
}

export default function CreateTripForm() {
  const [title, setTitle] = useState("");
  const [country, setCountry] = useState("");
  const [days, setDays] = useState(5);
  const [nights, setNights] = useState(4);
  const [groups, setGroups] = useState<GroupPlanState[]>([newGroup()]);
  const [submitted, setSubmitted] = useState<CreateTripInput | null>(null);

  const totalPeople = useMemo(
    () => groups.reduce((sum, g) => sum + (g.memberCount || 0), 0),
    [groups]
  );

  function updateGroup(id: string, patch: Partial<GroupPlanState>) {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trip: CreateTripInput = {
      title,
      basicInfo: {
        country,
        days,
        nights,
        totalPeople,
        groups: groups.map(({ id, label, type, memberCount }) => ({
          id,
          label,
          type,
          memberCount,
        })),
      },
      accommodations: groups.map((g) => ({
        groupId: g.id,
        roomCount: g.roomCount,
        beds: { doubleBeds: g.doubleBeds, singleBeds: g.singleBeds },
      })),
      flightPreferences: groups.map((g) => ({
        groupId: g.id,
        outbound: g.outbound,
        inbound: g.inbound,
      })),
    };
    setSubmitted(trip);
    // 寫入報告資料，讓「行程規劃」與「費用拆帳」頁自動帶入這裡填的國家/天數/群組
    useReportStore.getState().setTripBasics({
      country,
      days,
      nights,
      groups: trip.basicInfo.groups,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      {/* 旅遊基本資訊 */}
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

      {/* 住宿需求：依群組設定，才能拆分住宿費 */}
      <SectionCard
        title="🏨 住宿需求（依群組）"
        hint="每個群組分開設定房間與床位，之後依群組拆分住宿費。例：4 位家人 → 1 房 2 大床；3 人 → 1 大床 + 1 單人床。"
      >
        <div className="flex flex-col gap-4">
          {groups.map((g, i) => {
            const capacity = bedCapacity({ doubleBeds: g.doubleBeds, singleBeds: g.singleBeds });
            const enough = capacity >= g.memberCount;
            return (
              <div
                key={g.id}
                className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <GroupHeading group={g} index={i} />
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className={labelClass}>房間數</label>
                    <input
                      type="number"
                      min={1}
                      className={inputClass}
                      value={g.roomCount}
                      onChange={(e) => updateGroup(g.id, { roomCount: Number(e.target.value) })}
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass}>大床數</label>
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      value={g.doubleBeds}
                      onChange={(e) => updateGroup(g.id, { doubleBeds: Number(e.target.value) })}
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass}>單人床數</label>
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      value={g.singleBeds}
                      onChange={(e) => updateGroup(g.id, { singleBeds: Number(e.target.value) })}
                      required
                    />
                  </div>
                </div>
                <p
                  className={
                    "mt-2 text-xs " +
                    (enough
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400")
                  }
                >
                  {g.roomCount} 房 · {g.doubleBeds} 大床 + {g.singleBeds} 單人床，可睡{" "}
                  {capacity} 人{enough ? " ✓" : `（不足，此群組共 ${g.memberCount} 人）`}
                </p>
              </div>
            );
          })}
        </div>
      </SectionCard>

      {/* 航班偏好：依群組用時段拉霸，之後依區間搜尋航空公司 */}
      <SectionCard
        title="✈️ 航班時段偏好（依群組）"
        hint="拉動時段找出可接受的出發時間範圍，之後依此搜尋符合的航空公司與航班，並依群組拆分機票費。"
      >
        <div className="flex flex-col gap-4">
          {groups.map((g, i) => (
            <div
              key={g.id}
              className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <GroupHeading group={g} index={i} />
              <div className="mb-4 flex flex-wrap gap-2">
                {(Object.keys(FLIGHT_PRESETS) as FlightPresetKey[]).map((key) => {
                  const preset = FLIGHT_PRESETS[key];
                  const active =
                    sameRange(g.outbound, preset.outbound) && sameRange(g.inbound, preset.inbound);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        updateGroup(g.id, {
                          outbound: { ...preset.outbound },
                          inbound: { ...preset.inbound },
                        })
                      }
                      className={
                        "rounded-full border px-3 py-1 text-xs font-medium transition " +
                        (active
                          ? "border-sky-500 bg-sky-500 text-white"
                          : "border-zinc-300 text-zinc-600 hover:border-sky-400 hover:text-sky-600 dark:border-zinc-700 dark:text-zinc-400")
                      }
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <DualRangeSlider
                  label="🛫 去程出發時段"
                  value={g.outbound}
                  onChange={(v) => updateGroup(g.id, { outbound: v })}
                />
                <DualRangeSlider
                  label="🛬 回程出發時段"
                  value={g.inbound}
                  onChange={(v) => updateGroup(g.id, { inbound: v })}
                />
              </div>
            </div>
          ))}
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
          <p className="mb-2 font-semibold text-emerald-700 dark:text-emerald-300">
            ✅ 旅程資料已建立，國家/天數/同行群組已帶入「行程規劃」與「費用拆帳」頁
          </p>
          <pre className="overflow-x-auto rounded-lg bg-white p-3 text-xs text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
            {JSON.stringify(submitted, null, 2)}
          </pre>
        </div>
      )}
    </form>
  );
}
