"use client";

import { useEffect, useMemo, useState } from "react";
import { useReportStore } from "@/stores/reportStore";
import { GROUP_TYPE_LABELS, GroupType, TravelerGroup } from "@/types/trip";
import {
  buildBreakdown,
  formatNTD,
  HOTEL_PLANS,
  HotelPlanId,
  quoteDriving,
  quoteFlight,
  quoteHotel,
  quoteTransit,
  slotOfHour,
  TIME_SLOT_LABELS,
  TimeSlot,
  TransportMode,
} from "@/lib/pricing";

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

/** 時段拉桿（單一時間點，06–23） */
function HourSlider({
  label,
  hour,
  onChange,
}: {
  label: string;
  hour: number;
  onChange: (h: number) => void;
}) {
  const slot = slotOfHour(hour);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm text-zinc-600 dark:text-zinc-400">{label}</span>
        <span className="text-sm font-semibold text-sky-600 dark:text-sky-400">
          {String(hour).padStart(2, "0")}:00（{TIME_SLOT_LABELS[slot]}）
        </span>
      </div>
      <input
        type="range"
        min={6}
        max={23}
        step={1}
        value={hour}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-sky-600"
        aria-label={label}
      />
      <div className="flex justify-between text-[10px] text-zinc-400 dark:text-zinc-500">
        <span>06:00</span>
        <span>早</span>
        <span>11:00</span>
        <span>午</span>
        <span>16:00</span>
        <span>晚</span>
        <span>23:00</span>
      </div>
    </div>
  );
}

// ---------- 圓餅（甜甜圈）圖 ----------

interface PieSlice {
  name: string;
  value: number;
  colorVar: string;
}

function polar(cx: number, cy: number, r: number, angle: number): [number, number] {
  // 座標取到小數兩位：Math.cos/sin 在 Node 與瀏覽器的最後一位浮點數可能不同，
  // 不取整會造成 SSR hydration mismatch
  const round = (n: number) => Math.round(n * 100) / 100;
  return [round(cx + r * Math.cos(angle)), round(cy + r * Math.sin(angle))];
}

function donutArc(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  start: number,
  end: number
): string {
  const [x1, y1] = polar(cx, cy, rOuter, start);
  const [x2, y2] = polar(cx, cy, rOuter, end);
  const [x3, y3] = polar(cx, cy, rInner, end);
  const [x4, y4] = polar(cx, cy, rInner, start);
  const large = end - start > Math.PI ? 1 : 0;
  return (
    `M ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${large} 1 ${x2} ${y2} ` +
    `L ${x3} ${y3} A ${rInner} ${rInner} 0 ${large} 0 ${x4} ${y4} Z`
  );
}

/** 費用組成甜甜圈圖：hover 時中央顯示該項明細 */
function CostDonut({ slices }: { slices: PieSlice[] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total <= 0) return null;

  const cx = 110;
  const cy = 110;
  const rOuter = 90;
  const rInner = 56;
  let angle = -Math.PI / 2;

  const segments = slices.map((slice, i) => {
    const sweep = (slice.value / total) * Math.PI * 2;
    const seg = {
      ...slice,
      i,
      start: angle,
      end: angle + sweep,
      pct: (slice.value / total) * 100,
    };
    angle += sweep;
    return seg;
  });

  const center = hovered !== null ? segments[hovered] : null;

  return (
    <div className="viz-root flex flex-col items-center gap-3">
      <svg
        width={220}
        height={220}
        role="img"
        aria-label="費用組成圓餅圖"
        style={{ overflow: "visible" }}
        className="mx-8"
      >
        {segments.map((seg) => (
          <path
            key={seg.name}
            d={donutArc(cx, cy, hovered === seg.i ? rOuter + 4 : rOuter, rInner, seg.start, seg.end)}
            fill={`var(${seg.colorVar})`}
            stroke="var(--viz-surface)"
            strokeWidth={2}
            onMouseEnter={() => setHovered(seg.i)}
            onMouseLeave={() => setHovered(null)}
            style={{ cursor: "pointer", transition: "d 0.15s" }}
          />
        ))}
        {/* 外側直接標籤（小於 8% 只留圖例） */}
        {segments
          .filter((seg) => seg.pct >= 8)
          .map((seg) => {
            const mid = (seg.start + seg.end) / 2;
            const [lx, ly] = polar(cx, cy, rOuter + 14, mid);
            const anchor = Math.cos(mid) > 0.2 ? "start" : Math.cos(mid) < -0.2 ? "end" : "middle";
            return (
              <text
                key={seg.name}
                x={lx}
                y={ly}
                textAnchor={anchor}
                dominantBaseline="middle"
                className="fill-zinc-600 text-[11px] dark:fill-zinc-300"
              >
                {seg.name} {Math.round(seg.pct)}%
              </text>
            );
          })}
        {/* 中央資訊：預設總額，hover 顯示分項 */}
        <text
          x={cx}
          y={cy - 8}
          textAnchor="middle"
          className="fill-zinc-500 text-[11px] dark:fill-zinc-400"
        >
          {center ? center.name : "全團總費用"}
        </text>
        <text
          x={cx}
          y={cy + 12}
          textAnchor="middle"
          className="fill-zinc-900 text-[14px] font-bold dark:fill-zinc-50"
        >
          {formatNTD(center ? center.value : total)}
        </text>
      </svg>
      {/* 圖例 */}
      <div className="flex flex-wrap justify-center gap-3">
        {segments.map((seg) => (
          <span
            key={seg.name}
            className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300"
          >
            <span
              className="inline-block h-3 w-3 rounded-sm"
              style={{ background: `var(${seg.colorVar})` }}
            />
            {seg.name} {formatNTD(seg.value)}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------- 主儀表板 ----------

let groupSeq = 0;
function newGroup(label = "", memberCount = 2): TravelerGroup {
  groupSeq += 1;
  return { id: `bgroup-${Date.now()}-${groupSeq}`, label, type: "couple", memberCount };
}

export default function BudgetDashboard() {
  // 團員與天數
  const [groups, setGroups] = useState<TravelerGroup[]>([
    newGroup("小明夫妻"),
    newGroup("阿華夫妻"),
  ]);
  const [days, setDays] = useState(5);
  const [nights, setNights] = useState(4);

  // 機票：國內旅遊常常沒有搭飛機（離島才可能需要）
  const [hasFlight, setHasFlight] = useState(true);
  const [outboundHour, setOutboundHour] = useState(8);
  const [returnHour, setReturnHour] = useState(18);
  /** 自訂每人來回票價（空字串 = 使用時段模擬價） */
  const [customFlight, setCustomFlight] = useState("");

  // 住宿
  const [hotelPlanId, setHotelPlanId] = useState<HotelPlanId | "custom">("double-rooms");
  /** 自訂住宿：自己查到的飯店與房價 */
  const [customHotel, setCustomHotel] = useState({ name: "", pricePerNight: 3000, rooms: 1 });

  // 交通
  const [transportMode, setTransportMode] = useState<TransportMode | "custom">("driving");
  /** 自訂交通：全團總金額（高鐵/客運/包車等，不套用大眾運輸或自駕的公式） */
  const [customTransport, setCustomTransport] = useState({ name: "", total: "" });

  // 是否已完成從 localStorage 復原資料；復原完成前不可寫回草稿，
  // 否則會用畫面上的初始空白值覆蓋掉還沒讀進來的舊資料
  const [hydrated, setHydrated] = useState(false);

  // 「建立旅程」頁填的天數/夜數/群組，以及本頁自己的表單草稿（機票時段、
  // 住宿方案、交通方式），都在 F5 後從 localStorage 復原；zustand persist
  // 是非同步復原，掛載當下可能還沒 hydrate 完，要等 hydration 完成才讀值
  useEffect(() => {
    function seed() {
      const stored = useReportStore.getState();
      const draft = stored.budgetDraft;
      if (draft) {
        if (draft.groups.length > 0) setGroups(draft.groups);
        setDays(draft.days);
        setNights(draft.nights);
        setHasFlight(draft.hasFlight ?? true);
        setOutboundHour(draft.outboundHour);
        setReturnHour(draft.returnHour);
        setCustomFlight(draft.customFlight);
        setHotelPlanId(draft.hotelPlanId as HotelPlanId | "custom");
        setCustomHotel(draft.customHotel);
        setTransportMode(draft.transportMode as TransportMode | "custom");
        if (draft.customTransport) setCustomTransport(draft.customTransport);
      } else {
        if (stored.tripGroups.length > 0) setGroups(stored.tripGroups.map((g) => ({ ...g })));
        if (stored.days > 0) setDays(stored.days);
        if (stored.nights > 0) setNights(stored.nights);
      }
      setHydrated(true);
    }
    if (useReportStore.persist.hasHydrated()) {
      seed();
    } else {
      return useReportStore.persist.onFinishHydration(seed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 本頁表單草稿即時同步到 localStorage，等復原完成後才開始寫，
  // 避免用初始空白值蓋掉舊資料
  useEffect(() => {
    if (!hydrated) return;
    useReportStore.getState().setBudgetDraft({
      groups,
      days,
      nights,
      hasFlight,
      outboundHour,
      returnHour,
      customFlight,
      hotelPlanId,
      customHotel,
      transportMode,
      customTransport,
    });
  }, [hydrated, groups, days, nights, hasFlight, outboundHour, returnHour, customFlight, hotelPlanId, customHotel, transportMode, customTransport]);

  const people = useMemo(
    () => groups.reduce((s, g) => s + (g.memberCount || 0), 0),
    [groups]
  );

  // ---- 計算 ----
  const flightSim = quoteFlight(outboundHour, returnHour, people);
  const useCustomFlight = customFlight !== "" && Number(customFlight) > 0;
  const flightPerPerson = useCustomFlight ? Math.round(Number(customFlight)) : flightSim.perPerson;
  const flightTotal = hasFlight ? flightPerPerson * people : 0;
  const flightDesc = !hasFlight
    ? "無機票（國內旅遊）"
    : `${useCustomFlight ? "自訂票價" : `${TIME_SLOT_LABELS[flightSim.outboundSlot]}去${TIME_SLOT_LABELS[flightSim.returnSlot]}回`} · 每人來回 ${formatNTD(flightPerPerson)}`;

  const hotelQuotes = HOTEL_PLANS.map((p) => quoteHotel(p, people, nights));
  const isCustomHotel = hotelPlanId === "custom";
  const standardHotel = hotelQuotes.find((q) => q.plan.id === hotelPlanId);
  const hotelTotal = isCustomHotel
    ? customHotel.pricePerNight * customHotel.rooms * nights
    : standardHotel!.total;
  const hotelDesc = isCustomHotel
    ? `${customHotel.name || "自訂住宿"} · ${customHotel.rooms} 間 × 每晚 ${formatNTD(customHotel.pricePerNight)} × ${nights} 晚`
    : `${standardHotel!.rooms} 間${standardHotel!.plan.label}（${standardHotel!.plan.bedNote}）× ${nights} 晚`;

  const transit = quoteTransit(people, days);
  const driving = quoteDriving(people, days);
  const isCustomTransport = transportMode === "custom";
  const transport = transportMode === "transit" ? transit : driving;
  const transportTotal = isCustomTransport ? Number(customTransport.total) || 0 : transport.total;
  const transportDesc = isCustomTransport
    ? `${customTransport.name || "自訂交通"} · 全團 ${formatNTD(transportTotal)}`
    : `${transportMode === "transit" ? "大眾運輸" : `自駕（${transport.cars} 台車）`} · ${transport.note}`;
  const breakdown = buildBreakdown(flightTotal, hotelTotal, transportTotal, people);

  const cheapestHotel = [...hotelQuotes].sort((a, b) => a.total - b.total)[0];
  const cheaperTransport = transit.total <= driving.total ? transit : driving;

  // 同步拆帳摘要到報告資料（/report 頁匯出 PDF 用）
  useEffect(() => {
    useReportStore.getState().setBudget({
      people,
      days,
      nights,
      groups: groups.map((g) => ({ label: g.label, memberCount: g.memberCount })),
      flightDesc,
      hotelDesc,
      transportDesc,
      flightTotal,
      hotelTotal,
      transportTotal,
      grandTotal: breakdown.grandTotal,
      perPerson: breakdown.perPerson,
      perCouple: breakdown.perCouple,
    });
  }, [people, days, nights, groups, flightDesc, flightTotal, hotelDesc, hotelTotal, transportDesc, transportTotal, breakdown.grandTotal, breakdown.perPerson, breakdown.perCouple]);

  function updateGroup(id: string, patch: Partial<TravelerGroup>) {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 團員設定 */}
      <SectionCard title="👥 團員與天數" hint="拆帳以群組為單位；例如 2 對夫妻 = 4 人。">
        <div className="mb-4 grid grid-cols-2 gap-4 sm:max-w-xs">
          <div>
            <label className={labelClass}>天數（交通）</label>
            <input type="number" min={1} className={inputClass} value={days}
              onChange={(e) => setDays(Number(e.target.value))} />
          </div>
          <div>
            <label className={labelClass}>夜數（住宿）</label>
            <input type="number" min={1} className={inputClass} value={nights}
              onChange={(e) => setNights(Number(e.target.value))} />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {groups.map((g, i) => (
            <div key={g.id}
              className="flex flex-wrap items-end gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="min-w-40 flex-1">
                <label className={labelClass}>群組名稱</label>
                <input className={inputClass} value={g.label}
                  onChange={(e) => updateGroup(g.id, { label: e.target.value })}
                  placeholder={`群組 ${i + 1}`} />
              </div>
              <div className="w-28">
                <label className={labelClass}>類型</label>
                <select className={inputClass} value={g.type}
                  onChange={(e) => updateGroup(g.id, { type: e.target.value as GroupType })}>
                  {(Object.keys(GROUP_TYPE_LABELS) as GroupType[]).map((t) => (
                    <option key={t} value={t}>{GROUP_TYPE_LABELS[t]}</option>
                  ))}
                </select>
              </div>
              <div className="w-24">
                <label className={labelClass}>人數</label>
                <input type="number" min={1} className={inputClass} value={g.memberCount}
                  onChange={(e) => updateGroup(g.id, { memberCount: Number(e.target.value) })} />
              </div>
              <button type="button"
                onClick={() => setGroups((prev) => prev.filter((x) => x.id !== g.id))}
                disabled={groups.length === 1}
                className="rounded-lg px-3 py-2 text-sm text-red-500 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-red-950">
                移除
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between">
          <button type="button" onClick={() => setGroups((prev) => [...prev, newGroup()])}
            className="rounded-lg border border-dashed border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:border-sky-400 hover:text-sky-600 dark:border-zinc-700 dark:text-zinc-400">
            ＋ 新增群組
          </button>
          <span className="text-sm text-zinc-500 dark:text-zinc-400">
            總人數：<strong className="text-sky-600 dark:text-sky-400">{people}</strong> 人
          </span>
        </div>
      </SectionCard>

      {/* 1. 機票計算器 */}
      <SectionCard
        title="✈️ 機票計算器"
        hint="拉動時間軸選擇出發與回程時間，價格依時段動態模擬：早去、晚回最熱門也最貴。"
      >
        <label className="mb-4 flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input
            type="checkbox"
            checked={hasFlight}
            onChange={(e) => setHasFlight(e.target.checked)}
          />
          這趟有機票費用（國內旅遊沒有的話取消勾選；離島航班則保持勾選）
        </label>
        {hasFlight ? (
          <>
            <div className="grid gap-6 sm:grid-cols-2">
              <HourSlider label="🛫 出發時間" hour={outboundHour} onChange={setOutboundHour} />
              <HourSlider label="🛬 回程時間" hour={returnHour} onChange={setReturnHour} />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl bg-sky-50 p-4 dark:bg-sky-950/50">
              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                {useCustomFlight
                  ? "自訂票價"
                  : `${TIME_SLOT_LABELS[flightSim.outboundSlot]}去${TIME_SLOT_LABELS[flightSim.returnSlot]}回`}
              </span>
              <span className="text-sm text-zinc-600 dark:text-zinc-400">
                每人來回 <strong className="text-sky-700 dark:text-sky-300">{formatNTD(flightPerPerson)}</strong>
              </span>
              <span className="ml-auto text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                全團 {formatNTD(flightTotal)}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="text-sm text-zinc-600 dark:text-zinc-400">
                ✏️ 自己查到的票價（每人來回，元）：
              </label>
              <input
                type="number"
                min={0}
                placeholder="留空用模擬價"
                className="w-36 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                value={customFlight}
                onChange={(e) => setCustomFlight(e.target.value)}
              />
              {useCustomFlight && (
                <button type="button" onClick={() => setCustomFlight("")}
                  className="text-xs text-sky-600 hover:underline dark:text-sky-400">
                  改回模擬價
                </button>
              )}
            </div>
          </>
        ) : (
          <p className="rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
            這趟沒有機票費用，拆帳不會計入這項。
          </p>
        )}
      </SectionCard>

      {/* 2. 住宿計算器 */}
      <SectionCard
        title="🏨 住宿計算器"
        hint={`依 ${people} 人 ${nights} 晚計算兩種房型方案的總價差異，點選要採用的方案。`}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {hotelQuotes.map((q) => {
            const active = q.plan.id === hotelPlanId;
            const isCheapest = q.plan.id === cheapestHotel.plan.id;
            const diff = q.total - cheapestHotel.total;
            return (
              <button key={q.plan.id} type="button" onClick={() => setHotelPlanId(q.plan.id)}
                className={
                  "rounded-xl border p-4 text-left transition " +
                  (active
                    ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500 dark:bg-sky-950/50"
                    : "border-zinc-200 bg-zinc-50 hover:border-sky-300 dark:border-zinc-800 dark:bg-zinc-900")
                }>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {q.rooms} 間{q.plan.label}
                  </span>
                  {isCheapest ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                      最省
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                      +{formatNTD(diff)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {q.plan.bedNote} · 每間每晚 {formatNTD(q.plan.pricePerRoomNight)} × {nights} 晚
                </p>
                <p className="mt-2 text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  {formatNTD(q.total)}
                </p>
              </button>
            );
          })}
          {/* 自訂住宿：自己查到的飯店與房價 */}
          <div
            onClick={() => setHotelPlanId("custom")}
            className={
              "cursor-pointer rounded-xl border p-4 transition sm:col-span-2 " +
              (isCustomHotel
                ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500 dark:bg-sky-950/50"
                : "border-dashed border-zinc-300 bg-zinc-50 hover:border-sky-300 dark:border-zinc-700 dark:bg-zinc-900")
            }
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-zinc-900 dark:text-zinc-100">✏️ 自訂住宿</span>
              {isCustomHotel && (
                <span className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  {formatNTD(hotelTotal)}
                </span>
              )}
            </div>
            <div className="mt-2 grid gap-3 sm:grid-cols-3" onClick={(e) => e.stopPropagation()}>
              <div>
                <label className={labelClass}>飯店名稱</label>
                <input className={inputClass} value={customHotel.name}
                  placeholder="例如：博多東急REI"
                  onChange={(e) => setCustomHotel((c) => ({ ...c, name: e.target.value }))} />
              </div>
              <div>
                <label className={labelClass}>每間每晚（元）</label>
                <input type="number" min={0} className={inputClass} value={customHotel.pricePerNight}
                  onChange={(e) => setCustomHotel((c) => ({ ...c, pricePerNight: Number(e.target.value) }))} />
              </div>
              <div>
                <label className={labelClass}>間數</label>
                <input type="number" min={1} className={inputClass} value={customHotel.rooms}
                  onChange={(e) => setCustomHotel((c) => ({ ...c, rooms: Number(e.target.value) }))} />
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 3. 交通計算器 */}
      <SectionCard
        title="🚗 交通計算器"
        hint="大眾運輸按人數乘算；自駕（租車＋油錢）按人數平分。點選要採用的方式。"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {[transit, driving].map((q) => {
            const active = q.mode === transportMode;
            const isCheaper = q.mode === cheaperTransport.mode;
            const diff = q.total - cheaperTransport.total;
            return (
              <button key={q.mode} type="button" onClick={() => setTransportMode(q.mode)}
                className={
                  "rounded-xl border p-4 text-left transition " +
                  (active
                    ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500 dark:bg-sky-950/50"
                    : "border-zinc-200 bg-zinc-50 hover:border-sky-300 dark:border-zinc-800 dark:bg-zinc-900")
                }>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {q.mode === "transit" ? "🚌 大眾運輸" : `🚗 自駕（${q.cars} 台車）`}
                  </span>
                  {isCheaper ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                      較省
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                      +{formatNTD(diff)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{q.note}</p>
                <p className="mt-2 text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  {formatNTD(q.total)}
                  <span className="ml-2 text-xs font-normal text-zinc-500 dark:text-zinc-400">
                    （每人 {formatNTD(q.perPerson)}）
                  </span>
                </p>
              </button>
            );
          })}
          {/* 自訂交通：高鐵/客運/包車等，不套用大眾運輸或自駕的公式 */}
          <div
            onClick={() => setTransportMode("custom")}
            className={
              "cursor-pointer rounded-xl border p-4 transition sm:col-span-2 " +
              (isCustomTransport
                ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500 dark:bg-sky-950/50"
                : "border-dashed border-zinc-300 bg-zinc-50 hover:border-sky-300 dark:border-zinc-700 dark:bg-zinc-900")
            }
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-zinc-900 dark:text-zinc-100">✏️ 自訂交通</span>
              {isCustomTransport && (
                <span className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  {formatNTD(transportTotal)}
                </span>
              )}
            </div>
            <div className="mt-2 grid gap-3 sm:grid-cols-2" onClick={(e) => e.stopPropagation()}>
              <div>
                <label className={labelClass}>說明（例如：高鐵、客運、包車）</label>
                <input className={inputClass} value={customTransport.name}
                  placeholder="例如：南投包車兩天"
                  onChange={(e) => setCustomTransport((c) => ({ ...c, name: e.target.value }))} />
              </div>
              <div>
                <label className={labelClass}>全團總金額（元）</label>
                <input type="number" min={0} className={inputClass} value={customTransport.total}
                  placeholder="0"
                  onChange={(e) => setCustomTransport((c) => ({ ...c, total: e.target.value }))} />
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 4. 拆帳系統 */}
      <SectionCard title="💰 拆帳系統" hint="依上方選擇即時彙總；金額為模擬價格。">
        {/* 三個彙總卡 */}
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: "單人費用", value: breakdown.perPerson },
            { label: "情侶 / 家庭（2 人）", value: breakdown.perCouple },
            { label: `全團總費用（${people} 人）`, value: breakdown.grandTotal },
          ].map((t, i) => (
            <div key={t.label}
              className={
                "rounded-xl border p-4 text-center " +
                (i === 2
                  ? "border-sky-300 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/50"
                  : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900")
              }>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.label}</p>
              <p className="mt-1 text-xl font-bold text-zinc-900 dark:text-zinc-50">
                {formatNTD(t.value)}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          {/* 圓餅圖 */}
          <CostDonut
            slices={[
              { name: "機票", value: breakdown.flightTotal, colorVar: "--viz-series-1" },
              { name: "住宿", value: breakdown.hotelTotal, colorVar: "--viz-series-2" },
              { name: "交通", value: breakdown.transportTotal, colorVar: "--viz-series-3" },
            ]}
          />

          {/* 明細表 */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                  <th className="py-2 pr-3 font-medium">項目</th>
                  <th className="py-2 pr-3 text-right font-medium">全團</th>
                  <th className="py-2 pr-3 text-right font-medium">單人</th>
                  <th className="py-2 text-right font-medium">2 人</th>
                </tr>
              </thead>
              <tbody className="text-zinc-700 dark:text-zinc-300">
                {[
                  { name: "✈️ 機票", total: breakdown.flightTotal },
                  { name: "🏨 住宿", total: breakdown.hotelTotal },
                  {
                    name: transportMode === "transit" ? "🚌 交通" : transportMode === "custom" ? "✏️ 交通" : "🚗 交通",
                    total: breakdown.transportTotal,
                  },
                ].map((row) => {
                  const per = Math.round(row.total / Math.max(1, people));
                  return (
                    <tr key={row.name} className="border-b border-zinc-100 dark:border-zinc-800">
                      <td className="py-2 pr-3">{row.name}</td>
                      <td className="py-2 pr-3 text-right">{formatNTD(row.total)}</td>
                      <td className="py-2 pr-3 text-right">{formatNTD(per)}</td>
                      <td className="py-2 text-right">{formatNTD(per * 2)}</td>
                    </tr>
                  );
                })}
                <tr className="font-semibold text-zinc-900 dark:text-zinc-50">
                  <td className="py-2 pr-3">合計</td>
                  <td className="py-2 pr-3 text-right">{formatNTD(breakdown.grandTotal)}</td>
                  <td className="py-2 pr-3 text-right">{formatNTD(breakdown.perPerson)}</td>
                  <td className="py-2 text-right">{formatNTD(breakdown.perCouple)}</td>
                </tr>
              </tbody>
            </table>

            {/* 各群組應付 */}
            <h3 className="mt-5 mb-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              各群組應付
            </h3>
            <table className="w-full text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
              <tbody className="text-zinc-700 dark:text-zinc-300">
                {groups.map((g, i) => (
                  <tr key={g.id} className="border-b border-zinc-100 dark:border-zinc-800">
                    <td className="py-2 pr-3">
                      {g.label || `群組 ${i + 1}`}
                      <span className="ml-1 text-xs text-zinc-400">
                        （{GROUP_TYPE_LABELS[g.type]} · {g.memberCount} 人）
                      </span>
                    </td>
                    <td className="py-2 text-right font-medium">
                      {formatNTD(breakdown.perPerson * g.memberCount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
