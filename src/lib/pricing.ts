/**
 * 費用計算與拆帳模組 — 定價邏輯（純函數，方便測試與之後接真實 API）
 *
 * ⚠️ 所有單價都是「模擬價格」（新台幣），之後可換成
 * 機票比價 API / 訂房 API 的真實報價，計算結構不變。
 */

// ---------- 機票計算器 ----------

/** 時段：早 / 午 / 晚 */
export type TimeSlot = "morning" | "noon" | "evening";

export const TIME_SLOT_LABELS: Record<TimeSlot, string> = {
  morning: "早",
  noon: "午",
  evening: "晚",
};

/** 依小時判斷時段：早 06–11、午 11–16、晚 16–23 */
export function slotOfHour(hour: number): TimeSlot {
  if (hour < 11) return "morning";
  if (hour < 16) return "noon";
  return "evening";
}

/** 來回機票基準價（每人） */
export const FLIGHT_BASE_ROUND_TRIP = 8000;

/**
 * 時段價格係數（模擬市場行情）：
 * 出發：早去最熱門最貴，晚去最便宜。
 * 回程：晚回最熱門最貴，早回最便宜。
 */
const OUTBOUND_MULTIPLIER: Record<TimeSlot, number> = {
  morning: 1.15,
  noon: 1.0,
  evening: 0.9,
};
const RETURN_MULTIPLIER: Record<TimeSlot, number> = {
  morning: 0.85,
  noon: 1.0,
  evening: 1.15,
};

export interface FlightQuote {
  outboundSlot: TimeSlot;
  returnSlot: TimeSlot;
  /** 每人來回票價 */
  perPerson: number;
  /** 全團機票總價 */
  total: number;
}

/** 依出發/回程時間（小時）模擬機票價格 */
export function quoteFlight(
  outboundHour: number,
  returnHour: number,
  people: number
): FlightQuote {
  const outboundSlot = slotOfHour(outboundHour);
  const returnSlot = slotOfHour(returnHour);
  const perPerson = Math.round(
    (FLIGHT_BASE_ROUND_TRIP / 2) * OUTBOUND_MULTIPLIER[outboundSlot] +
      (FLIGHT_BASE_ROUND_TRIP / 2) * RETURN_MULTIPLIER[returnSlot]
  );
  return { outboundSlot, returnSlot, perPerson, total: perPerson * people };
}

// ---------- 住宿計算器 ----------

export type HotelPlanId = "double-rooms" | "quad-rooms";

export interface HotelPlan {
  id: HotelPlanId;
  label: string;
  bedNote: string;
  /** 每間每晚價格 */
  pricePerRoomNight: number;
  /** 每間可住人數 */
  capacity: number;
}

export const HOTEL_PLANS: HotelPlan[] = [
  {
    id: "double-rooms",
    label: "雙人房",
    bedNote: "一大床",
    pricePerRoomNight: 3200,
    capacity: 2,
  },
  {
    id: "quad-rooms",
    label: "四人房",
    bedNote: "兩小床或兩大床",
    pricePerRoomNight: 5400,
    capacity: 4,
  },
];

export interface HotelQuote {
  plan: HotelPlan;
  /** 需要幾間 */
  rooms: number;
  /** 住宿總價（間數 × 每晚 × 夜數） */
  total: number;
}

/** 計算某個房型方案的住宿總價（例：4 人 → 兩間雙人房 vs 一間四人房） */
export function quoteHotel(plan: HotelPlan, people: number, nights: number): HotelQuote {
  const rooms = Math.max(1, Math.ceil(people / plan.capacity));
  return { plan, rooms, total: rooms * plan.pricePerRoomNight * nights };
}

// ---------- 交通計算器 ----------

export type TransportMode = "transit" | "driving";

export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  transit: "大眾運輸",
  driving: "自駕",
};

/** 大眾運輸：一日券每人每天 */
export const TRANSIT_PASS_PER_PERSON_DAY = 800;
/** 自駕：租車每車每天 + 油錢每車每天，每車可坐 5 人 */
export const CAR_RENTAL_PER_DAY = 2500;
export const FUEL_PER_DAY = 600;
export const CAR_CAPACITY = 5;

export interface TransportQuote {
  mode: TransportMode;
  /** 自駕時需要幾台車；大眾運輸為 0 */
  cars: number;
  total: number;
  perPerson: number;
  /** 計算說明（顯示在 UI 上） */
  note: string;
}

/** 大眾運輸：按人數乘算 */
export function quoteTransit(people: number, days: number): TransportQuote {
  const total = TRANSIT_PASS_PER_PERSON_DAY * people * days;
  return {
    mode: "transit",
    cars: 0,
    total,
    perPerson: TRANSIT_PASS_PER_PERSON_DAY * days,
    note: `一日券 ${TRANSIT_PASS_PER_PERSON_DAY.toLocaleString()} 元 × ${people} 人 × ${days} 天`,
  };
}

/** 自駕：租車費 + 油錢，按人數平分 */
export function quoteDriving(people: number, days: number): TransportQuote {
  const cars = Math.max(1, Math.ceil(people / CAR_CAPACITY));
  const total = (CAR_RENTAL_PER_DAY + FUEL_PER_DAY) * cars * days;
  return {
    mode: "driving",
    cars,
    total,
    perPerson: Math.round(total / people),
    note: `（租車 ${CAR_RENTAL_PER_DAY.toLocaleString()} + 油錢 ${FUEL_PER_DAY.toLocaleString()}）元 × ${cars} 台車 × ${days} 天 ÷ ${people} 人`,
  };
}

// ---------- 拆帳系統 ----------

export interface CostBreakdown {
  flightTotal: number;
  hotelTotal: number;
  transportTotal: number;
  /** 全團總費用 */
  grandTotal: number;
  /** 單人費用 */
  perPerson: number;
  /** 情侶 / 家庭（2 人）費用 */
  perCouple: number;
}

/** 彙總三大費用並拆分成單人 / 2 人 / 全團 */
export function buildBreakdown(
  flightTotal: number,
  hotelTotal: number,
  transportTotal: number,
  people: number
): CostBreakdown {
  const grandTotal = flightTotal + hotelTotal + transportTotal;
  const perPerson = Math.round(grandTotal / Math.max(1, people));
  return {
    flightTotal,
    hotelTotal,
    transportTotal,
    grandTotal,
    perPerson,
    perCouple: perPerson * 2,
  };
}

/** 金額顯示：NT$ 12,345 */
export function formatNTD(amount: number): string {
  return `NT$ ${Math.round(amount).toLocaleString("zh-TW")}`;
}
