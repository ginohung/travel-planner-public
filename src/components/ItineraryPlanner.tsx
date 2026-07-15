"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Attraction,
  ExtractAttractionsResponse,
  LatLng,
  ReferenceSource,
} from "@/types/attraction";
import {
  BuildItineraryResponse,
  DayHotel,
  DayPlan,
  DistanceMatrix,
  HotelStay,
  Itinerary,
  ItineraryStop,
  TravelEstimates,
  TravelMode,
} from "@/types/itinerary";
import { useReportStore } from "@/stores/reportStore";
import { userApiKeyHeaders } from "@/lib/user-api-headers";
import ApiKeySettings from "@/components/ApiKeySettings";
import {
  mapsDayRouteUrl,
  mapsDirUrl,
  mapsDirUrlFromHotel,
  mapsDirUrlFromPoint,
  mapsDirUrlToPoint,
  mapsHotelUrl,
  mapsPlaceUrl,
} from "@/lib/maps-links";

// Leaflet 操作 window/document，SSR 會出錯，動態載入並關掉 SSR
const ItineraryMap = dynamic(() => import("@/components/ItineraryMap"), { ssr: false });

/** 顯示用的交通方式：多了「旅遊專車」——沒有獨立的路線資料來源，沿用自駕的距離／時間估算 */
type DisplayMode = TravelMode | "tour";
const DISPLAY_MODE_LABELS: Record<DisplayMode, string> = {
  driving: "自駕",
  transit: "大眾運輸",
  tour: "旅遊專車",
};
const DISPLAY_MODE_ICONS: Record<DisplayMode, string> = {
  driving: "🚗",
  transit: "🚌",
  tour: "🚐",
};
function legKeyOf(m: DisplayMode): TravelMode {
  return m === "transit" ? "transit" : "driving";
}

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 " +
  "focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200 " +
  "dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-sky-900 " +
  "disabled:opacity-50 disabled:cursor-not-allowed";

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

function isUrl(content: string): boolean {
  return /^https?:\/\//i.test(content.trim());
}

/** "10:30" → 630 分鐘 */
function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
}

function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} 分`;
  return `${Math.floor(minutes / 60)} 小時 ${minutes % 60} 分`;
}

function formatDistance(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

function formatClock(minutesFromMidnight: number): string {
  const h = Math.floor(minutesFromMidnight / 60) % 24;
  const m = Math.round(minutesFromMidnight % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

interface DayDraft {
  day: number; // 1 起算
  content: string;
  free: boolean;
}

function makeDrafts(count: number, prev: DayDraft[] = []): DayDraft[] {
  return Array.from({ length: count }, (_, i) => {
    const existing = prev[i];
    return { day: i + 1, content: existing?.content ?? "", free: existing?.free ?? false };
  });
}

let hotelSeq = 0;
let customStopSeq = 0;

/**
 * 行程規劃：依天輸入行程文字（或網址），AI 擷取景點後自動分析距離、交通方式、
 * 來回航班與住宿／午晚餐時間，產生每日行程；產生後可自訂出發時間、手動新增／
 * 上移／下移／搬移／刪除景點，調整後交通時間會自動重算。
 */
export default function ItineraryPlanner() {
  const setCountry = useReportStore((s) => s.setCountry);
  const userApiKeys = useReportStore((s) => s.userApiKeys);

  const [country, setLocalCountry] = useState("日本");
  const [days, setDays] = useState(5);
  const [dayDrafts, setDayDrafts] = useState<DayDraft[]>(() => makeDrafts(5));
  // 國內旅遊常常沒有搭飛機（離島才可能需要）；沒勾就不會送出 flight，
  // 每天起訖點改用飯店計算，不會被硬套機場入境/離境的邏輯
  const [hasFlight, setHasFlight] = useState(true);
  const [arrivalTime, setArrivalTime] = useState("10:30");
  const [departureTime, setDepartureTime] = useState("18:00");
  const [airportAddress, setAirportAddress] = useState("");
  const [hotelStays, setHotelStays] = useState<HotelStay[]>([
    { id: "stay-1", name: "", address: "", fromNight: 1, toNight: 4 },
  ]);
  const [mode, setMode] = useState<DisplayMode>("driving");
  // 每天可獨立覆蓋交通方式（day 編號 → 顯示模式）；沒設定的天用上面的全域預設值
  const [dayModes, setDayModes] = useState<Record<number, DisplayMode>>({});

  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [matrices, setMatrices] = useState<{ driving: DistanceMatrix; transit: DistanceMatrix } | null>(null);
  // 手動調整過程中，補算出來但原本矩陣裡沒有的路段（例如自訂新增的景點）
  const [extraLegs, setExtraLegs] = useState<Record<string, Record<string, TravelEstimates>>>({});
  // 使用者自訂的每日出發時間（day 編號 → 分鐘，覆蓋掉系統算出來的 startMinutes）
  const [startOverrides, setStartOverrides] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  // 手動新增景點的小表單狀態
  const [addingToDay, setAddingToDay] = useState<number | null>(null);
  const [newStopName, setNewStopName] = useState("");
  const [newStopAddress, setNewStopAddress] = useState("");
  const [addingBusy, setAddingBusy] = useState(false);

  // 是否已完成從 localStorage 復原資料；復原完成前不可寫回草稿，
  // 否則會用畫面上的初始空白值覆蓋掉還沒讀進來的舊資料
  const [hydrated, setHydrated] = useState(false);

  // 「建立旅程」頁填的天數，以及本頁自己的表單草稿與已產生的行程，
  // 都在 F5 後從 localStorage 復原；zustand persist 是非同步復原，
  // 掛載當下可能還沒 hydrate 完，要等 hydration 完成才讀值
  useEffect(() => {
    function seed() {
      const stored = useReportStore.getState();
      setLocalCountry(stored.country);
      const draft = stored.plannerDraft;
      if (draft) {
        setDays(draft.dayDrafts.length || stored.days || 5);
        setDayDrafts(draft.dayDrafts);
        setHasFlight(draft.hasFlight ?? true);
        setArrivalTime(draft.arrivalTime);
        setDepartureTime(draft.departureTime);
        setAirportAddress(draft.airportAddress);
        if (draft.hotelStays.length > 0) setHotelStays(draft.hotelStays);
        setMode(draft.mode as DisplayMode);
        setDayModes(draft.dayModes as Record<number, DisplayMode>);
      } else if (stored.days && stored.days > 0) {
        setDays(stored.days);
        setDayDrafts((prev) => makeDrafts(stored.days, prev));
        setHotelStays((prev) => prev.map((s) => ({ ...s, toNight: Math.max(1, stored.days - 1) })));
      }
      if (stored.itinerary) setItinerary(stored.itinerary);
      setHydrated(true);
    }
    if (useReportStore.persist.hasHydrated()) {
      seed();
    } else {
      return useReportStore.persist.onFinishHydration(seed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 分析前的表單草稿（每日文字、航班、住宿等）即時同步到 localStorage，
  // 等復原完成後才開始寫，避免用初始空白值蓋掉舊資料
  useEffect(() => {
    if (!hydrated) return;
    useReportStore.getState().setPlannerDraft({
      dayDrafts,
      hasFlight,
      arrivalTime,
      departureTime,
      airportAddress,
      hotelStays,
      mode,
      dayModes,
    });
  }, [hydrated, dayDrafts, hasFlight, arrivalTime, departureTime, airportAddress, hotelStays, mode, dayModes]);

  // 行程一有變動（包含手動調整），就同步到報告頁
  useEffect(() => {
    if (itinerary) useReportStore.getState().setItinerary(itinerary);
  }, [itinerary]);

  function handleDaysChange(n: number) {
    const next = Math.max(1, n);
    setDays(next);
    setDayDrafts((prev) => makeDrafts(next, prev));
  }

  async function handleAnalyze() {
    setError(null);
    setWarnings([]);
    setStartOverrides({});
    setExtraLegs({});
    setDayModes({});
    const activeDrafts = dayDrafts.filter((d) => !d.free && d.content.trim() !== "");
    if (activeDrafts.length === 0) {
      setError("請至少在一天填入行程文字或網址（自由行的天可以留白）");
      return;
    }
    setLoading(true);
    try {
      // 1. 依天擷取景點（每個來源對應固定的一天，之後直接以此覆蓋 AI 自己猜的天數）
      const sources: ReferenceSource[] = activeDrafts.map((d) => ({
        id: `day-${d.day}`,
        type: isUrl(d.content) ? "url" : "text",
        content: d.content.trim(),
      }));
      const extractRes = await fetch("/api/attractions", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...userApiKeyHeaders(userApiKeys) },
        body: JSON.stringify({ sources }),
      });
      if (!extractRes.ok) {
        const data = await extractRes.json().catch(() => null);
        throw new Error(data?.error ?? `景點擷取失敗（${extractRes.status}）`);
      }
      const extractData: ExtractAttractionsResponse = await extractRes.json();
      setWarnings(extractData.warnings ?? []);

      const attractions: Attraction[] = extractData.attractions.map((a) => {
        const m = /^day-(\d+)$/.exec(a.sourceId);
        return m ? { ...a, day: Number(m[1]) } : a;
      });
      if (attractions.length === 0) {
        setError("沒有擷取到任何景點，請確認貼上的內容，或改貼頁面文字而非網址");
        setLoading(false);
        return;
      }

      // 2. 呼叫行程分析（距離矩陣、航班、住宿、午晚餐時間都在這一步計算；
      //    有標示天數的景點會照使用者輸入的原始順序排，不會被重新排序）
      const freeDays = dayDrafts.filter((d) => d.free).map((d) => d.day);
      const itinRes = await fetch("/api/itinerary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attractions,
          days,
          optimizeFor: "driving",
          flight: hasFlight
            ? {
                arrivalMinutes: toMinutes(arrivalTime),
                departureMinutes: toMinutes(departureTime),
                airportAddress: airportAddress.trim() || undefined,
              }
            : undefined,
          hotelStays: hotelStays.filter((s) => s.name.trim()),
          freeDays,
        }),
      });
      if (!itinRes.ok) {
        const data = await itinRes.json().catch(() => null);
        throw new Error(data?.error ?? `行程分析失敗（${itinRes.status}）`);
      }
      const itinData: BuildItineraryResponse = await itinRes.json();
      setItinerary(itinData.itinerary);
      setMatrices(itinData.matrices ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "分析失敗");
    } finally {
      setLoading(false);
    }
  }

  // ---- 手動調整：上移／下移／搬到其他天／刪除／新增自訂景點 ----

  /**
   * 查兩點之間的交通時間：優先查原本算好的距離矩陣；查不到（例如手動新增的
   * 自訂景點，不在原本矩陣裡）就即時呼叫 /api/directions 補算一次並快取起來。
   */
  async function getLeg(
    fromId: string,
    fromLoc: LatLng | undefined,
    toId: string,
    toLoc: LatLng | undefined
  ): Promise<TravelEstimates | null> {
    const mDriving = matrices?.driving[fromId]?.[toId];
    const mTransit = matrices?.transit[fromId]?.[toId];
    if (mDriving && mTransit) return { driving: mDriving, transit: mTransit };

    const cached = extraLegs[fromId]?.[toId];
    if (cached) return cached;

    if (!fromLoc || !toLoc) return null;
    try {
      const res = await fetch("/api/directions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin: fromLoc, destination: toLoc }),
      });
      if (!res.ok) return null;
      const data: TravelEstimates = await res.json();
      setExtraLegs((prev) => ({ ...prev, [fromId]: { ...(prev[fromId] ?? {}), [toId]: data } }));
      return data;
    } catch {
      return null;
    }
  }

  /** 重新計算一天內每站的 travelFromPrev；isFirstDay 時第一站優先用機場當起點 */
  async function recomputeStops(
    stops: ItineraryStop[],
    departureHotel: DayHotel | undefined,
    isFirstDay: boolean
  ): Promise<ItineraryStop[]> {
    const airportLoc = itinerary?.flight?.airportLocation;
    const result: ItineraryStop[] = [];
    for (let i = 0; i < stops.length; i++) {
      const stop = stops[i];
      if (i === 0) {
        if (isFirstDay && airportLoc) {
          const leg = await getLeg("airport", airportLoc, stop.attraction.id, stop.attraction.location);
          if (leg) {
            result.push({ ...stop, travelFromPrev: leg });
            continue;
          }
        }
        if (departureHotel?.location) {
          const leg = await getLeg(
            `hotel-${departureHotel.id}`,
            departureHotel.location,
            stop.attraction.id,
            stop.attraction.location
          );
          result.push({ ...stop, travelFromPrev: leg });
        } else {
          result.push({ ...stop, travelFromPrev: null });
        }
        continue;
      }
      const prevAttraction = stops[i - 1].attraction;
      const leg = await getLeg(prevAttraction.id, prevAttraction.location, stop.attraction.id, stop.attraction.location);
      result.push({ ...stop, travelFromPrev: leg });
    }
    return result;
  }

  function updateDays(mutator: (days: DayPlan[]) => DayPlan[]) {
    setItinerary((prev) => {
      if (!prev) return prev;
      const cloned = prev.days.map((d) => ({ ...d, stops: [...d.stops] }));
      return { ...prev, days: mutator(cloned) };
    });
  }

  /** 停留時間可自訂：不影響交通路段，只需直接更新該站的 stayMinutes */
  function updateStayMinutes(dayIdx: number, stopIdx: number, minutes: number) {
    if (!Number.isFinite(minutes) || minutes < 0) return;
    updateDays((days) => {
      const stops = [...days[dayIdx].stops];
      stops[stopIdx] = { ...stops[stopIdx], stayMinutes: minutes };
      days[dayIdx] = { ...days[dayIdx], stops };
      return days;
    });
  }

  async function moveStop(dayIdx: number, stopIdx: number, delta: number) {
    if (!itinerary) return;
    const stops = [...itinerary.days[dayIdx].stops];
    const target = stopIdx + delta;
    if (target < 0 || target >= stops.length) return;
    [stops[stopIdx], stops[target]] = [stops[target], stops[stopIdx]];
    const recomputed = await recomputeStops(stops, itinerary.days[dayIdx].departureHotel, dayIdx === 0);
    updateDays((days) => {
      days[dayIdx] = { ...days[dayIdx], stops: recomputed };
      return days;
    });
  }

  async function moveStopToDay(dayIdx: number, stopIdx: number, targetDayIdx: number) {
    if (dayIdx === targetDayIdx || !itinerary) return;
    const sourceStops = [...itinerary.days[dayIdx].stops];
    const [moved] = sourceStops.splice(stopIdx, 1);
    const targetStops = [...itinerary.days[targetDayIdx].stops, moved];
    const [recomputedSource, recomputedTarget] = await Promise.all([
      recomputeStops(sourceStops, itinerary.days[dayIdx].departureHotel, dayIdx === 0),
      recomputeStops(targetStops, itinerary.days[targetDayIdx].departureHotel, targetDayIdx === 0),
    ]);
    updateDays((days) => {
      days[dayIdx] = { ...days[dayIdx], stops: recomputedSource };
      days[targetDayIdx] = { ...days[targetDayIdx], stops: recomputedTarget };
      return days;
    });
  }

  async function removeStop(dayIdx: number, stopIdx: number) {
    if (!itinerary) return;
    const stops = [...itinerary.days[dayIdx].stops];
    stops.splice(stopIdx, 1);
    const recomputed = await recomputeStops(stops, itinerary.days[dayIdx].departureHotel, dayIdx === 0);
    updateDays((days) => {
      days[dayIdx] = { ...days[dayIdx], stops: recomputed };
      return days;
    });
  }

  /** 手動新增一個自訂景點到某一天（填地址才能算交通時間，沒填也能加入） */
  async function handleAddCustomStop(dayIdx: number) {
    if (!newStopName.trim() || !itinerary) return;
    setAddingBusy(true);
    try {
      let location: LatLng | undefined;
      if (newStopAddress.trim()) {
        const res = await fetch("/api/geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address: newStopAddress.trim() }),
        });
        if (res.ok) {
          const data = await res.json();
          location = data.location ?? undefined;
        }
      }
      customStopSeq += 1;
      const attraction: Attraction = {
        id: `custom-${Date.now()}-${customStopSeq}`,
        name: newStopName.trim(),
        description: "手動新增的景點",
        sourceId: "custom",
        tags: ["自訂"],
        location,
      };
      const stops: ItineraryStop[] = [
        ...itinerary.days[dayIdx].stops,
        { attraction, stayMinutes: 60, travelFromPrev: null },
      ];
      const recomputed = await recomputeStops(stops, itinerary.days[dayIdx].departureHotel, dayIdx === 0);
      updateDays((days) => {
        days[dayIdx] = { ...days[dayIdx], stops: recomputed };
        return days;
      });
      setNewStopName("");
      setNewStopAddress("");
      setAddingToDay(null);
    } finally {
      setAddingBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <ApiKeySettings />
      {/* 基本設定 */}
      <SectionCard title="🌏 基本設定">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              目的地國家
            </label>
            <input
              className={inputClass}
              value={country}
              onChange={(e) => {
                setLocalCountry(e.target.value);
                setCountry(e.target.value);
              }}
              placeholder="例如：日本"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              總天數
            </label>
            <input
              type="number"
              min={1}
              max={14}
              className={inputClass}
              value={days}
              onChange={(e) => handleDaysChange(Number(e.target.value))}
            />
          </div>
          <div className="flex items-end">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              國家與天數會同步到「費用拆帳」與「旅行報告」頁。
            </span>
          </div>
        </div>
      </SectionCard>

      {/* 每日行程文字 */}
      <SectionCard
        title="📝 每日行程"
        hint="貼上每一天想去的景點文字（或部落格網址），依你寫的順序原樣排入行程（不會重新排序），系統只補算距離、交通方式與時間。標為自由行的天不會排景點。"
      >
        <div className="flex flex-col gap-3">
          {dayDrafts.map((d) => (
            <div
              key={d.day}
              className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                  Day {d.day}
                </span>
                <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={d.free}
                    onChange={(e) =>
                      setDayDrafts((prev) =>
                        prev.map((x) => (x.day === d.day ? { ...x, free: e.target.checked } : x))
                      )
                    }
                  />
                  🏖️ 自由行（不排景點）
                </label>
              </div>
              <textarea
                className={inputClass + " min-h-20 resize-y"}
                value={d.content}
                disabled={d.free}
                onChange={(e) =>
                  setDayDrafts((prev) =>
                    prev.map((x) => (x.day === d.day ? { ...x, content: e.target.value } : x))
                  )
                }
                placeholder={
                  d.free
                    ? "此天為自由行，不需輸入"
                    : `貼上第 ${d.day} 天的行程／景點文字，或網址（https://…）`
                }
              />
            </div>
          ))}
        </div>
      </SectionCard>

      {/* 航班與住宿 */}
      <SectionCard title="✈️ 來回航班與住宿">
        <label className="mb-4 flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input
            type="checkbox"
            checked={hasFlight}
            onChange={(e) => setHasFlight(e.target.checked)}
          />
          這趟有搭飛機（國內旅遊沒有的話取消勾選；離島航班則保持勾選）
        </label>
        {hasFlight && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                🛬 抵達時間
                <input
                  type="time"
                  value={arrivalTime}
                  onChange={(e) => setArrivalTime(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                🛫 回程起飛
                <input
                  type="time"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className={inputClass}
                />
              </label>
            </div>
            <div className="mt-4">
              <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                ✈️ 機場（選填）
              </label>
              <input
                className={inputClass}
                value={airportAddress}
                onChange={(e) => setAirportAddress(e.target.value)}
                placeholder="例如：福岡機場，或完整地址"
              />
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                填了才能精算「入境→第一站」「最後一站→機場離境」的實際交通時間；留空則用預設緩衝時間估算。
              </p>
            </div>
          </>
        )}

        <div className="mt-4">
          <p className="mb-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            🏨 住宿飯店（{Math.max(0, days - 1)} 晚；可分段換飯店）
          </p>
          <div className="flex flex-col gap-2">
            {hotelStays.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2">
                <input
                  className="w-40 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  placeholder="飯店名稱"
                  value={s.name}
                  onChange={(e) =>
                    setHotelStays((p) => p.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)))
                  }
                />
                <input
                  className="min-w-48 flex-1 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  placeholder="地址（例如：福岡市博多區博多駅前2-1-1）"
                  value={s.address}
                  onChange={(e) =>
                    setHotelStays((p) => p.map((x) => (x.id === s.id ? { ...x, address: e.target.value } : x)))
                  }
                />
                <label className="flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                  第
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, days - 1)}
                    value={s.fromNight}
                    className="w-12 rounded-lg border border-zinc-300 bg-white px-1 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    onChange={(e) =>
                      setHotelStays((p) =>
                        p.map((x) => (x.id === s.id ? { ...x, fromNight: Number(e.target.value) } : x))
                      )
                    }
                  />
                  ～
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, days - 1)}
                    value={s.toNight}
                    className="w-12 rounded-lg border border-zinc-300 bg-white px-1 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    onChange={(e) =>
                      setHotelStays((p) =>
                        p.map((x) => (x.id === s.id ? { ...x, toNight: Number(e.target.value) } : x))
                      )
                    }
                  />
                  晚
                </label>
                <button
                  type="button"
                  onClick={() => setHotelStays((p) => p.filter((x) => x.id !== s.id))}
                  disabled={hotelStays.length === 1}
                  className="text-xs text-red-500 hover:underline disabled:opacity-40"
                >
                  移除
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              setHotelStays((p) => {
                hotelSeq += 1;
                const nextFrom = Math.min(Math.max(1, days - 1), (p[p.length - 1]?.toNight ?? 0) + 1);
                return [
                  ...p,
                  { id: `stay-${Date.now()}-${hotelSeq}`, name: "", address: "", fromNight: nextFrom, toNight: Math.max(1, days - 1) },
                ];
              })
            }
            className="mt-2 rounded-lg border border-dashed border-zinc-300 px-3 py-1 text-xs text-zinc-600 hover:border-sky-400 hover:text-sky-600 dark:border-zinc-700 dark:text-zinc-400"
          >
            ＋ 中途換飯店
          </button>
        </div>
      </SectionCard>

      {/* 分析按鈕 */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleAnalyze}
          disabled={loading}
          className="rounded-xl bg-sky-600 px-6 py-3 text-sm font-semibold text-white shadow hover:bg-sky-500 disabled:cursor-wait disabled:opacity-60"
        >
          {loading ? "AI 分析中…" : "🤖 AI 分析行程（含距離、交通、住宿與餐點時間）"}
        </button>
        <div className="ml-auto flex rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-700">
          {(Object.keys(DISPLAY_MODE_LABELS) as DisplayMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={
                "rounded-md px-3 py-1 text-xs font-medium transition " +
                (mode === m
                  ? "bg-sky-600 text-white"
                  : "text-zinc-600 hover:text-sky-600 dark:text-zinc-400")
              }
            >
              {DISPLAY_MODE_ICONS[m]} {DISPLAY_MODE_LABELS[m]}
            </button>
          ))}
        </div>
      </div>
      <p className="-mt-4 text-xs text-zinc-500 dark:text-zinc-400">
        以上是預設交通方式；每一天可在下方行程表獨立切換。
      </p>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {warnings.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/50">
          <p className="mb-1 text-sm font-medium text-amber-700 dark:text-amber-300">
            ⚠️ 擷取過程有 {warnings.length} 項提醒，請詳閱下方景點是否真的是你輸入的內容
          </p>
          <ul className="list-disc pl-5 text-xs text-amber-700 dark:text-amber-400">
            {warnings.map((w) => (
              <li key={w} className="break-all">{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 行程結果 */}
      {itinerary && (
        <SectionCard
          title="📅 每日行程表"
          hint="可自訂每天出發時間；用 ▲▼ 調整順序、下拉選單搬到其他天、按 ✕ 移除，或手動新增自己的景點；調整後交通時間會自動重算。"
        >
          <ItineraryMap itinerary={itinerary} />
          <div className="grid gap-4 md:grid-cols-2">
            {itinerary.days.map((day, dayIdx) => {
              let clock = startOverrides[day.day] ?? day.startMinutes ?? 9 * 60;
              let lunchDone = clock >= 13 * 60;
              let dinnerDone = false;
              const dayMode = dayModes[day.day] ?? mode;
              const modeKey = legKeyOf(dayMode);
              const totalTravel = day.stops.reduce(
                (sum, s) => sum + (s.travelFromPrev?.[modeKey].durationSeconds ?? 0),
                0
              );

              // 每天固定的起訖錨點：第一天從機場出發、最後一天最後回到機場、
              // 其他天最後回今晚住宿的飯店——直接用已經驗證過座標的機場/飯店位置，
              // 不需要（也不該）讓使用者手動把機場/飯店加成自訂景點。
              const isLastDay = dayIdx === itinerary.days.length - 1;
              const airportLoc = itinerary.flight?.airportLocation;
              // 整日路線的起訖點：跟上面 leadingAnchor/trailingAnchor 同一套邏輯，
              // 不能只從第一個景點開始、最後一個景點結束，那樣少算了機場/飯店那兩段
              const dayRouteLeadingPoint = dayIdx === 0 && airportLoc ? airportLoc : day.departureHotel?.location;
              const dayRouteTrailingPoint = isLastDay && airportLoc ? airportLoc : day.hotel?.location;
              const dayRouteUrl = mapsDayRouteUrl(day, modeKey, dayRouteLeadingPoint, dayRouteTrailingPoint);
              const leadingAnchor =
                dayIdx === 0 && airportLoc
                  ? {
                      icon: "✈️",
                      label: `抵達機場${itinerary.flight?.airportAddress ? `「${itinerary.flight.airportAddress}」` : ""}`,
                      clock: itinerary.flight!.arrivalMinutes,
                    }
                  : null;
              let trailingAnchor: {
                icon: string;
                label: string;
                location: LatLng;
                leg: TravelEstimates | null;
              } | null = null;
              if (!day.free && day.stops.length > 0) {
                const lastStop = day.stops[day.stops.length - 1].attraction;
                const syncLeg = (toId: string): TravelEstimates | null => {
                  const d = matrices?.driving[lastStop.id]?.[toId];
                  const t = matrices?.transit[lastStop.id]?.[toId];
                  if (d && t) return { driving: d, transit: t };
                  return extraLegs[lastStop.id]?.[toId] ?? null;
                };
                if (isLastDay && airportLoc) {
                  trailingAnchor = {
                    icon: "✈️",
                    label: "前往機場",
                    location: airportLoc,
                    leg: syncLeg("airport"),
                  };
                } else if (day.hotel?.location) {
                  trailingAnchor = {
                    icon: "🏨",
                    label: `返回「${day.hotel.name}」`,
                    location: day.hotel.location,
                    leg: syncLeg(`hotel-${day.hotel.id}`),
                  };
                }
              }
              return (
                <div
                  key={day.day}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">Day {day.day}</h3>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {day.stops.length} 個景點 · 交通共 {formatDuration(totalTravel)}
                    </span>
                  </div>
                  <label className="mb-2 flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                    ⏰ 出發時間
                    <input
                      type="time"
                      value={formatClock(startOverrides[day.day] ?? day.startMinutes ?? 9 * 60)}
                      onChange={(e) =>
                        setStartOverrides((prev) => ({ ...prev, [day.day]: toMinutes(e.target.value) }))
                      }
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    {startOverrides[day.day] !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          setStartOverrides((prev) => {
                            const next = { ...prev };
                            delete next[day.day];
                            return next;
                          })
                        }
                        className="text-sky-600 hover:underline dark:text-sky-400"
                      >
                        還原系統建議時間
                      </button>
                    )}
                  </label>
                  <div className="mb-2 flex items-center gap-1 text-xs">
                    <span className="text-zinc-600 dark:text-zinc-400">交通方式</span>
                    <div className="flex rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-700">
                      {(Object.keys(DISPLAY_MODE_LABELS) as DisplayMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setDayModes((prev) => ({ ...prev, [day.day]: m }))}
                          className={
                            "rounded-md px-2 py-0.5 font-medium transition " +
                            (dayMode === m
                              ? "bg-sky-600 text-white"
                              : "text-zinc-600 hover:text-sky-600 dark:text-zinc-400")
                          }
                        >
                          {DISPLAY_MODE_ICONS[m]} {DISPLAY_MODE_LABELS[m]}
                        </button>
                      ))}
                    </div>
                  </div>
                  {(day.notes ?? []).map((n) => (
                    <p
                      key={n}
                      className="mb-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                    >
                      {n}
                    </p>
                  ))}
                  {day.departureHotel && (
                    <p className="mb-2 flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                      <span>🚏</span>
                      <span>今早從「{day.departureHotel.name}」出發</span>
                    </p>
                  )}
                  {day.stops.length === 0 && !day.free && (
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">自由活動（航班日或機動日）</p>
                  )}
                  {dayRouteUrl && (
                    <a
                      href={dayRouteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mb-3 inline-block rounded-lg border border-sky-300 px-3 py-1 text-xs font-medium text-sky-600 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-400 dark:hover:bg-sky-950"
                    >
                      🗺️ 在 Google Maps 開啟整日路線
                    </a>
                  )}
                  <ol className="relative ml-3 border-l-2 border-sky-200 dark:border-sky-900">
                    {leadingAnchor && (
                      <li className="pb-4 pl-5">
                        <div className="relative">
                          <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-zinc-900" />
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              {formatClock(leadingAnchor.clock)}
                            </span>
                            <span className="font-medium text-zinc-900 dark:text-zinc-100">
                              {leadingAnchor.icon} {leadingAnchor.label}
                            </span>
                          </div>
                        </div>
                      </li>
                    )}
                    {day.stops.map((stop, i) => {
                      const leg = stop.travelFromPrev?.[modeKey] ?? null;
                      if (leg) clock += leg.durationSeconds / 60;
                      let meal: { label: string; start: number } | null = null;
                      if (!lunchDone && clock >= 11 * 60 + 30) {
                        meal = { label: "🍜 午餐時間", start: clock };
                        clock += 60;
                        lunchDone = true;
                      } else if (!dinnerDone && clock >= 17 * 60 + 30) {
                        meal = { label: "🍣 晚餐時間", start: clock };
                        clock += 60;
                        dinnerDone = true;
                      }
                      const arrival = clock;
                      clock += stop.stayMinutes;
                      const prev = i > 0 ? day.stops[i - 1].attraction : null;
                      // 第一天第一站優先算「從機場出發」；其餘天的第一站沒有「上一個景點」時，
                      // 改看是否有出發起點飯店——不能無條件把第一站都標成「從飯店出發」，
                      // 否則第一天明明是機場直接前往第一站，也會被誤標、連錯路線連結
                      const fromAirport = i === 0 && dayIdx === 0 && airportLoc;
                      const fromHotel = i === 0 && !fromAirport ? day.departureHotel : undefined;
                      return (
                        <li key={stop.attraction.id} className="pb-4 pl-5 last:pb-0">
                          {leg && (prev || fromAirport || fromHotel) && (
                            <div className="-ml-5 mb-2 flex items-center gap-2 pl-5 text-xs text-zinc-500 dark:text-zinc-400">
                              <span>{fromAirport ? "✈️" : fromHotel ? "🏨" : DISPLAY_MODE_ICONS[dayMode]}</span>
                              <span>
                                {fromAirport && `從機場出發 · `}
                                {fromHotel && `從「${fromHotel.name}」出發 · `}
                                {formatDuration(leg.durationSeconds)} · {formatDistance(leg.distanceMeters)}
                              </span>
                              <a
                                href={
                                  prev
                                    ? mapsDirUrl(prev, stop.attraction, modeKey)
                                    : fromAirport
                                    ? mapsDirUrlFromPoint(airportLoc!, stop.attraction, modeKey)
                                    : mapsDirUrlFromHotel(fromHotel!, stop.attraction, modeKey)
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sky-600 hover:underline dark:text-sky-400"
                              >
                                路線 ↗
                              </a>
                            </div>
                          )}
                          {meal && (
                            <div className="-ml-5 mb-2 rounded-lg bg-orange-50 px-3 py-1.5 text-xs text-orange-700 dark:bg-orange-950 dark:text-orange-300">
                              {meal.label} {formatClock(meal.start)}–{formatClock(meal.start + 60)}
                            </div>
                          )}
                          <div className="relative">
                            <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-sky-500 dark:border-zinc-900" />
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                                {formatClock(arrival)}
                              </span>
                              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                {i + 1}. {stop.attraction.name}
                                {stop.attraction.sourceId === "custom" && (
                                  <span className="ml-1 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-normal text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                                    自訂
                                  </span>
                                )}
                              </span>
                              <a
                                href={mapsPlaceUrl(stop.attraction)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-sky-600 hover:underline dark:text-sky-400"
                              >
                                📍 地圖
                              </a>
                              {/* 手動調整控制 */}
                              <span className="ml-auto flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => moveStop(dayIdx, i, -1)}
                                  disabled={i === 0}
                                  title="上移"
                                  className="rounded border border-zinc-300 px-1.5 text-xs text-zinc-600 hover:border-sky-400 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-400"
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveStop(dayIdx, i, 1)}
                                  disabled={i === day.stops.length - 1}
                                  title="下移"
                                  className="rounded border border-zinc-300 px-1.5 text-xs text-zinc-600 hover:border-sky-400 disabled:opacity-30 dark:border-zinc-700 dark:text-zinc-400"
                                >
                                  ▼
                                </button>
                                <select
                                  value={dayIdx}
                                  onChange={(e) => moveStopToDay(dayIdx, i, Number(e.target.value))}
                                  title="搬到其他天"
                                  className="rounded border border-zinc-300 bg-white px-1 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
                                >
                                  {itinerary.days.map((d, k) => (
                                    <option key={d.day} value={k}>
                                      移至 Day {d.day}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => removeStop(dayIdx, i)}
                                  title="移除此景點"
                                  className="rounded border border-red-300 px-1.5 text-xs text-red-500 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950"
                                >
                                  ✕
                                </button>
                              </span>
                            </div>
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                              停留約
                              <input
                                type="number"
                                min={0}
                                step={15}
                                value={stop.stayMinutes}
                                onChange={(e) => updateStayMinutes(dayIdx, i, Number(e.target.value))}
                                className="w-14 rounded border border-zinc-300 bg-white px-1 py-0.5 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                              />
                              分 · {formatClock(arrival)}–{formatClock(arrival + stop.stayMinutes)}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                    {trailingAnchor && (
                      <li className="pl-5">
                        {trailingAnchor.leg && (
                          <div className="-ml-5 mb-2 flex items-center gap-2 pl-5 text-xs text-zinc-500 dark:text-zinc-400">
                            <span>{DISPLAY_MODE_ICONS[dayMode]}</span>
                            <span>
                              {formatDuration(trailingAnchor.leg[modeKey].durationSeconds)} ·{" "}
                              {formatDistance(trailingAnchor.leg[modeKey].distanceMeters)}
                            </span>
                            <a
                              href={mapsDirUrlToPoint(
                                day.stops[day.stops.length - 1].attraction,
                                trailingAnchor.location,
                                modeKey
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sky-600 hover:underline dark:text-sky-400"
                            >
                              路線 ↗
                            </a>
                          </div>
                        )}
                        <div className="relative">
                          <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-zinc-900" />
                          <div className="flex flex-wrap items-baseline gap-2">
                            {trailingAnchor.leg && (
                              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                {formatClock(clock + trailingAnchor.leg[modeKey].durationSeconds / 60)}
                              </span>
                            )}
                            <span className="font-medium text-zinc-900 dark:text-zinc-100">
                              {trailingAnchor.icon} {trailingAnchor.label}
                            </span>
                          </div>
                        </div>
                      </li>
                    )}
                  </ol>
                  {!dinnerDone && day.stops.length > 0 && (day.endMinutes ?? 19 * 60) >= 18 * 60 + 45 && (
                    <p className="mt-2 rounded-lg bg-orange-50 px-3 py-1.5 text-xs text-orange-700 dark:bg-orange-950 dark:text-orange-300">
                      🍣 晚餐時間 18:00 後自由安排（屋台／居酒屋）
                    </p>
                  )}
                  {day.hotel && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs dark:border-sky-900 dark:bg-sky-950/50">
                      <span>🏨</span>
                      <span className="font-medium text-zinc-800 dark:text-zinc-200">
                        今晚住宿：{day.hotel.name}
                      </span>
                      {day.hotel.address && (
                        <span className="text-zinc-500 dark:text-zinc-400">{day.hotel.address}</span>
                      )}
                      <a
                        href={mapsHotelUrl(day.hotel)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-auto text-sky-600 hover:underline dark:text-sky-400"
                      >
                        📍 地圖
                      </a>
                    </div>
                  )}

                  {/* 手動新增自訂景點 */}
                  {addingToDay === dayIdx ? (
                    <div className="mt-3 rounded-lg border border-dashed border-violet-300 bg-violet-50 p-2 dark:border-violet-800 dark:bg-violet-950/40">
                      <input
                        className="mb-1.5 w-full rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                        placeholder="景點名稱"
                        value={newStopName}
                        onChange={(e) => setNewStopName(e.target.value)}
                      />
                      <input
                        className="mb-1.5 w-full rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                        placeholder="地址（選填，填了才能算交通時間）"
                        value={newStopAddress}
                        onChange={(e) => setNewStopAddress(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddCustomStop(dayIdx)}
                          disabled={addingBusy || !newStopName.trim()}
                          className="rounded bg-violet-600 px-3 py-1 text-xs font-medium text-white hover:bg-violet-500 disabled:cursor-wait disabled:opacity-50"
                        >
                          {addingBusy ? "新增中…" : "確認新增"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAddingToDay(null);
                            setNewStopName("");
                            setNewStopAddress("");
                          }}
                          className="rounded border border-zinc-300 px-3 py-1 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingToDay(dayIdx)}
                      className="mt-3 w-full rounded-lg border border-dashed border-zinc-300 py-1.5 text-xs text-zinc-600 hover:border-violet-400 hover:text-violet-600 dark:border-zinc-700 dark:text-zinc-400"
                    >
                      ＋ 手動新增景點
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
