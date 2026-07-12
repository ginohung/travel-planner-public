import { Attraction, LatLng } from "@/types/attraction";
import {
  DayHotel,
  DayPlan,
  DistanceMatrix,
  FlightSchedule,
  HotelStay,
  Itinerary,
  ItineraryStop,
  TravelMode,
} from "@/types/itinerary";

/**
 * 排程演算法：把票選出的景點分配到每天。
 *
 * 若參考資料已標示「第幾天」（使用者自己排好的順序，例如貼上的行程文字用箭頭
 * 串起景點），就完全尊重使用者的原始順序，不重新排序——只補上交通時間估算。
 * 只有「沒有標示天數」的景點，才會用貪婪最近鄰演算法依地理位置自動分配。
 *
 * 之後若要交給 AI 排程，改用 buildSchedulingPrompt() 產生的 Prompt
 * 呼叫 Claude API，把回傳結果轉成 Itinerary 即可。
 */

/** 依標籤推估建議停留時間（分鐘） */
export function estimateStayMinutes(attraction: Attraction): number {
  const tags = attraction.tags;
  if (tags.some((t) => ["門票", "體驗", "水上活動"].includes(t))) return 120;
  if (tags.some((t) => ["購物", "美食", "夜間"].includes(t))) return 90;
  return 60;
}

/**
 * 貪婪最近鄰：回傳順路的景點順序（僅用於「沒有標示天數」的景點）。
 * 若給定 startId（例如當天出發的飯店），第一站改選「離飯店最近」的景點；
 * 否則從最北邊出發，避免南北來回跳。
 */
function nearestNeighborOrder(
  attractions: Attraction[],
  durations: DistanceMatrix,
  startId?: string
): Attraction[] {
  if (attractions.length <= 1) return [...attractions];

  let start: Attraction;
  if (startId && durations[startId]) {
    start = [...attractions].sort(
      (a, b) =>
        (durations[startId][a.id]?.durationSeconds ?? Infinity) -
        (durations[startId][b.id]?.durationSeconds ?? Infinity)
    )[0];
  } else {
    start = [...attractions].sort(
      (a, b) => (b.location?.lat ?? 0) - (a.location?.lat ?? 0)
    )[0];
  }

  const remaining = new Set(attractions.filter((a) => a.id !== start.id));
  const order: Attraction[] = [start];

  while (remaining.size > 0) {
    const current = order[order.length - 1];
    let best: Attraction | null = null;
    let bestDuration = Infinity;
    for (const candidate of remaining) {
      const leg = durations[current.id]?.[candidate.id];
      const d = leg?.durationSeconds ?? Infinity;
      if (d < bestDuration) {
        bestDuration = d;
        best = candidate;
      }
    }
    const next = best ?? remaining.values().next().value!;
    order.push(next);
    remaining.delete(next);
  }
  return order;
}

// 一天的預設觀光時窗與航班緩衝
const DAY_START = 9 * 60; // 09:00
const DAY_END = 19 * 60; // 19:00
const IMMIGRATION_BUFFER = 60; // 入境審查、領行李（不含交通時間）
const CHECKIN_BUFFER = 150; // 報到、安檢（不含交通時間）
// 沒有機場/景點座標時的預設機場↔市區交通時間
const DEFAULT_ARRIVAL_TRANSFER = 30;
const DEFAULT_DEPARTURE_TRANSFER = 60;

function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatKm(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

/**
 * 依序嘗試多個候選參考點（例如「當天實際的第一站/最後一站」優先、
 * 「飯店」次之），回傳第一個查得到真實交通時間的結果；都查不到就用預設值。
 */
function bestAirportTransfer(
  matrices: Record<TravelMode, DistanceMatrix>,
  airportLoc: LatLng | undefined,
  direction: "arrival" | "departure",
  candidates: Array<{ id: string; name: string; location?: LatLng } | undefined>,
  fallbackMinutes: number
): { minutes: number; note: string } {
  if (airportLoc) {
    for (const c of candidates) {
      if (!c?.location) continue;
      const leg =
        direction === "arrival"
          ? matrices.driving["airport"]?.[c.id]
          : matrices.driving[c.id]?.["airport"];
      if (leg) {
        const minutes = Math.round(leg.durationSeconds / 60);
        const place = direction === "arrival" ? `前往「${c.name}」` : `從「${c.name}」前往機場`;
        return { minutes, note: `🚗 ${minutes} 分（${formatKm(leg.distanceMeters)}）${place}` };
      }
    }
  }
  return { minutes: fallbackMinutes, note: "" };
}

/**
 * 最後一天的機場交通時間：優先計算「最後一站 → 飯店（拿行李）→ 機場」的真實兩段路程
 * （最後一站不一定順路經過機場，行李通常還寄放在飯店，得先繞回去拿）；
 * 查不到飯店或路段資料時，退回「最後一站／飯店」擇一直達機場估算。
 */
function departureTransfer(
  matrices: Record<TravelMode, DistanceMatrix>,
  airportLoc: LatLng | undefined,
  lastStop: { id: string; name: string; location?: LatLng } | undefined,
  hotelPoint: { id: string; name: string; location?: LatLng } | undefined,
  fallbackMinutes: number
): { minutes: number; note: string; viaHotel: boolean } {
  if (airportLoc && lastStop?.location && hotelPoint?.location) {
    const leg1 = matrices.driving[lastStop.id]?.[hotelPoint.id];
    const leg2 = matrices.driving[hotelPoint.id]?.["airport"];
    if (leg1 && leg2) {
      const m1 = Math.round(leg1.durationSeconds / 60);
      const m2 = Math.round(leg2.durationSeconds / 60);
      return {
        minutes: m1 + m2,
        note:
          `🚗 ${m1} 分（${formatKm(leg1.distanceMeters)}）從「${lastStop.name}」返回「${hotelPoint.name}」拿行李，` +
          `再 🚗 ${m2} 分（${formatKm(leg2.distanceMeters)}）前往機場`,
        viaHotel: true,
      };
    }
  }
  const fallback = bestAirportTransfer(matrices, airportLoc, "departure", [lastStop, hotelPoint], fallbackMinutes);
  return { ...fallback, viaHotel: false };
}

/** 每天可用的觀光時窗（依航班調整） */
interface DayWindow {
  startMinutes: number;
  endMinutes: number;
  notes: string[];
  hotel?: DayHotel;
  /** 今早出發的起點飯店（原始 HotelStay，含座標，供排程內部使用） */
  departFrom?: HotelStay;
}

/**
 * 計算每天的時間窗與提示文字。
 * `dayGroups`（可選）是每天實際、依序排好的景點清單（0 起算）；有提供時，
 * 第一天/最後一天的機場交通時間會優先用「機場↔實際第一站/最後一站」計算，
 * 沒提供（例如還沒分配景點前的粗估）就退回用飯店當參考點。
 */
function dayWindows(
  days: number,
  matrices: Record<TravelMode, DistanceMatrix>,
  flight?: FlightSchedule,
  hotelStays?: HotelStay[],
  dayGroups?: Attraction[][]
): DayWindow[] {
  // 第 n 晚（1 起算）住哪間；最後一天沒有晚上
  const hotelOfNight = (night: number): HotelStay | undefined =>
    hotelStays?.find((s) => s.name.trim() && s.fromNight <= night && night <= s.toNight);

  return Array.from({ length: days }, (_, d) => {
    let start = DAY_START;
    let end = DAY_END;
    const notes: string[] = [];
    const tonight = d < days - 1 ? hotelOfNight(d + 1) : undefined;
    const lastNight = d > 0 ? hotelOfNight(d) : undefined;
    // 今早從哪裡出發：第一天是機場抵達；其餘天是昨晚住的飯店
    const departFrom = d === 0 ? tonight : lastNight;
    const group = dayGroups?.[d] ?? [];

    if (flight && d === 0) {
      const firstStop = group[0];
      const { minutes: transferMinutes, note: transferNote } = bestAirportTransfer(
        matrices,
        flight.airportLocation,
        "arrival",
        [
          firstStop,
          tonight ? { id: `hotel-${tonight.id}`, name: tonight.name, location: tonight.location } : undefined,
        ],
        DEFAULT_ARRIVAL_TRANSFER
      );
      start = Math.max(DAY_START, flight.arrivalMinutes + IMMIGRATION_BUFFER + transferMinutes);
      notes.push(
        transferNote
          ? `✈️ ${formatClock(flight.arrivalMinutes)} 抵達機場，入境後 ${transferNote}，約 ${formatClock(start)} 開始行程`
          : `✈️ ${formatClock(flight.arrivalMinutes)} 抵達機場，入境與交通後約 ${formatClock(start)} 進市區`
      );
      if (flight.airportAddress && !flight.airportLocation) {
        notes.push(`⚠️「${flight.airportAddress}」機場地址無法定位，機場交通時間使用預設值估算`);
      }
    }
    // 今晚入住提醒（僅供參考，不佔用行程時間——行李可隨身攜帶或寄放車站置物櫃）
    if (d === 0 && tonight) {
      notes.push(`🧳 今晚入住「${tonight.name}」，行李可隨身攜帶或寄放車站置物櫃`);
    }
    if (d > 0 && d < days - 1 && lastNight && tonight && lastNight.id !== tonight.id) {
      notes.push(`🧳 今晚換住「${tonight.name}」，記得先辦理退房`);
    }
    // 每天最後一站回到今晚住宿的真實交通時間（僅供參考；不影響行程時間預算——
    // 最後一天有專屬的「最後一站→飯店→機場」計算，這裡的 tonight 天生就不會包含最後一天）
    if (tonight?.location && group.length > 0) {
      const lastStop = group[group.length - 1];
      const leg = lastStop.location ? matrices.driving[lastStop.id]?.[`hotel-${tonight.id}`] : undefined;
      if (leg) {
        const mins = Math.round(leg.durationSeconds / 60);
        notes.push(`🏨 🚗 ${mins} 分（${formatKm(leg.distanceMeters)}）從「${lastStop.name}」返回「${tonight.name}」`);
      }
    }
    // 最後一天：航班與退房提醒
    if (flight && d === days - 1) {
      const lastStop = group[group.length - 1];
      const hotelPoint = lastNight?.location
        ? { id: `hotel-${lastNight.id}`, name: lastNight.name, location: lastNight.location }
        : undefined;
      const { minutes: transferMinutes, note: transferNote, viaHotel } = departureTransfer(
        matrices,
        flight.airportLocation,
        lastStop,
        hotelPoint,
        DEFAULT_DEPARTURE_TRANSFER
      );
      end = Math.min(DAY_END, flight.departureMinutes - CHECKIN_BUFFER - transferMinutes);
      const endClock = formatClock(Math.max(end, start));
      notes.push(
        transferNote
          ? `✈️ ${formatClock(flight.departureMinutes)} 起飛，扣除報到安檢與 ${transferNote}，最晚 ${endClock} 結束行程`
          : `✈️ ${formatClock(flight.departureMinutes)} 起飛，最晚 ${endClock} 結束行程前往機場`
      );
      if (flight.airportAddress && !flight.airportLocation) {
        notes.push(`⚠️「${flight.airportAddress}」機場地址無法定位，機場交通時間使用預設值估算`);
      }
      // 已經算出「最後一站→飯店→機場」的真實路程時，上面的提示已經包含拿行李這段，
      // 不用再重複提醒；查不到真實路段時才用這則籠統提醒
      if (lastNight && !viaHotel) {
        notes.push(
          `🧳 退房後行李隨身，或寄放「${lastNight.name}」/車站置物櫃，往機場前取回`
        );
      }
    }
    // 出發起點飯店的地址地理編碼失敗時，明確告知使用者少算了這段交通時間
    if (departFrom && !departFrom.location) {
      notes.push(
        `⚠️「${departFrom.name}」地址無法定位，出發到第一站的交通時間未列入估算`
      );
    }

    return {
      startMinutes: start,
      endMinutes: Math.max(end, start),
      notes,
      hotel: tonight
        ? { id: tonight.id, name: tonight.name, address: tonight.address, location: tonight.location }
        : undefined,
      departFrom,
    };
  });
}

/** 把順路路線依每天可用時間比例切成 N 天（連續段）——僅用於沒有標示天數的景點 */
function splitIntoDays(order: Attraction[], windows: DayWindow[]): Attraction[][] {
  const n = order.length;
  // 可用時間扣掉午餐/晚餐各 60 分（時窗有涵蓋到才扣）
  const capacities = windows.map((w) => {
    let c = w.endMinutes - w.startMinutes;
    if (w.startMinutes < 12 * 60 && w.endMinutes > 13 * 60) c -= 60;
    if (w.startMinutes < 18 * 60 && w.endMinutes > 18 * 60 + 45) c -= 60;
    return Math.max(0, c);
  });
  const totalCap = capacities.reduce((s, c) => s + c, 0) || 1;

  // 按時間比例分配數量（最大餘數法，保證加總 = n）
  const raw = capacities.map((c) => (n * c) / totalCap);
  const counts = raw.map(Math.floor);
  let remain = n - counts.reduce((s, c) => s + c, 0);
  raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac)
    .forEach(({ i }) => {
      if (remain > 0 && capacities[i] > 0) {
        counts[i] += 1;
        remain -= 1;
      }
    });

  const result: Attraction[][] = [];
  let cursor = 0;
  for (const count of counts) {
    result.push(order.slice(cursor, cursor + count));
    cursor += count;
  }
  return result;
}

/** 主函數：產生每日行程（尊重使用者標示的天數順序、含航班/飯店的真實交通時間） */
export function buildItinerary(
  attractions: Attraction[],
  days: number,
  matrices: Record<TravelMode, DistanceMatrix>,
  optimizeFor: TravelMode = "driving",
  flight?: FlightSchedule,
  hotelStays?: HotelStay[],
  freeDays: number[] = []
): Itinerary {
  const freeSet = new Set(freeDays.filter((d) => d >= 1 && d <= days));
  const activeDays = Array.from({ length: days }, (_, i) => i + 1).filter((d) => !freeSet.has(d));

  const byDay = new Map<number, Attraction[]>();
  activeDays.forEach((d) => byDay.set(d, []));

  const hasDays = attractions.some((a) => typeof a.day === "number");

  // 粗估的時間窗（用飯店當參考點），只用來給「沒標示天數」的景點做地理容量分配
  const roughWindows = dayWindows(days, matrices, flight, hotelStays);

  if (hasDays && activeDays.length > 0) {
    // 有標示天數：完全依使用者原始順序放入對應天；沒標天數/落在自由行日的浮動分配
    const floating: Attraction[] = [];
    for (const a of attractions) {
      const d = a.day;
      if (typeof d === "number" && d >= 1 && d <= days && !freeSet.has(d)) {
        byDay.get(d)!.push(a); // 保留使用者原始順序，不重新排序
      } else {
        floating.push(a);
      }
    }
    if (floating.length > 0) {
      const orderedFloat = nearestNeighborOrder(floating, matrices[optimizeFor]);
      const groups = splitIntoDays(orderedFloat, activeDays.map((d) => roughWindows[d - 1]));
      activeDays.forEach((d, k) => byDay.get(d)!.push(...(groups[k] ?? [])));
    }
  } else if (activeDays.length > 0) {
    // 沒有任何天數標示：依地理順路 + 時間容量分配到各非自由行日
    const order = nearestNeighborOrder(attractions, matrices[optimizeFor]);
    const groups = splitIntoDays(order, activeDays.map((d) => roughWindows[d - 1]));
    activeDays.forEach((d, k) => byDay.set(d, groups[k] ?? []));
  }

  // 每天最終、依序排好的景點：有標天數＝完全尊重使用者順序；沒標天數＝天內做最近鄰排序
  const dayGroups: Attraction[][] = Array.from({ length: days }, (_, i) => {
    const dayNum = i + 1;
    if (freeSet.has(dayNum)) return [];
    const raw = byDay.get(dayNum) ?? [];
    return hasDays ? raw : raw.length > 1 ? nearestNeighborOrder(raw, matrices[optimizeFor]) : raw;
  });

  // 現在知道每天實際、依序的景點了，可以用真正的第一站/最後一站算機場交通時間
  const windows = dayWindows(days, matrices, flight, hotelStays, dayGroups);

  const dayPlans: DayPlan[] = windows.map((w, i) => {
    const dayNum = i + 1;
    const isFree = freeSet.has(dayNum);
    const group = isFree ? [] : dayGroups[i];
    const hotelStartId = w.departFrom?.location ? `hotel-${w.departFrom.id}` : undefined;
    const isFirstDay = i === 0;

    const stops: ItineraryStop[] = group.map((attraction, j) => {
      const prev = j > 0 ? group[j - 1] : null;
      if (prev) {
        return {
          attraction,
          stayMinutes: estimateStayMinutes(attraction),
          travelFromPrev: {
            driving: matrices.driving[prev.id][attraction.id],
            transit: matrices.transit[prev.id][attraction.id],
          },
        };
      }
      // 第一站：第一天優先用「機場 → 第一站」，否則用「飯店 → 第一站」
      if (isFirstDay && flight?.airportLocation && matrices.driving["airport"]?.[attraction.id]) {
        return {
          attraction,
          stayMinutes: estimateStayMinutes(attraction),
          travelFromPrev: {
            driving: matrices.driving["airport"][attraction.id],
            transit: matrices.transit["airport"][attraction.id],
          },
        };
      }
      if (hotelStartId && matrices.driving[hotelStartId]?.[attraction.id]) {
        return {
          attraction,
          stayMinutes: estimateStayMinutes(attraction),
          travelFromPrev: {
            driving: matrices.driving[hotelStartId][attraction.id],
            transit: matrices.transit[hotelStartId][attraction.id],
          },
        };
      }
      return { attraction, stayMinutes: estimateStayMinutes(attraction), travelFromPrev: null };
    });

    return {
      day: dayNum,
      startMinutes: w.startMinutes,
      endMinutes: w.endMinutes,
      departureHotel: w.departFrom
        ? {
            id: w.departFrom.id,
            name: w.departFrom.name,
            address: w.departFrom.address,
            location: w.departFrom.location,
          }
        : undefined,
      notes: isFree ? [...w.notes, "🏖️ 自由行日（自由活動，未安排景點）"] : w.notes,
      hotel: w.hotel,
      free: isFree,
      stops,
    };
  });

  return { days: dayPlans, optimizedFor: optimizeFor, flight, freeDays: [...freeSet] };
}

// ---------- 預留：AI 排程 Prompt ----------

/**
 * 產生給 Claude API 的排程 Prompt。
 * 之後要升級成 AI 排程時：把這個 Prompt 送給 Claude，
 * 要求回傳 JSON（每天的景點 id 順序），再組成 Itinerary。
 */
export function buildSchedulingPrompt(
  attractions: Attraction[],
  days: number,
  durations: DistanceMatrix
): string {
  const attractionList = attractions
    .map(
      (a) =>
        `- id: ${a.id}｜名稱: ${a.name}｜標籤: ${a.tags.join("、")}｜座標: ${a.location?.lat},${a.location?.lng}`
    )
    .join("\n");

  const durationLines: string[] = [];
  for (const fromId of Object.keys(durations)) {
    for (const toId of Object.keys(durations[fromId])) {
      durationLines.push(
        `${fromId} → ${toId}: ${Math.round(durations[fromId][toId].durationSeconds / 60)} 分鐘`
      );
    }
  }

  return `你是專業的旅遊行程規劃師。請把以下景點分配到 ${days} 天的行程中。

規劃原則：
1. 同一天的景點在地理位置上要順路，避免來回繞路。
2. 每天的總交通時間與停留時間要平衡，不要某天過度緊湊。
3. 有「夜間」標籤的景點盡量排在當天最後一站。
4. 有「水上活動」「體驗」標籤的景點需要較長時間，優先排在上午。

候選景點：
${attractionList}

點對點交通時間：
${durationLines.join("\n")}

請只回傳 JSON，格式為：
{ "days": [ { "day": 1, "attractionIds": ["id1", "id2"] }, ... ] }`;
}
