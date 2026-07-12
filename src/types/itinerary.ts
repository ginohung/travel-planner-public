import { Attraction, LatLng } from "@/types/attraction";

/**
 * 行程分析 — 資料結構
 */

/** 交通方式：自駕 / 大眾運輸 */
export type TravelMode = "driving" | "transit";

export const TRAVEL_MODE_LABELS: Record<TravelMode, string> = {
  driving: "自駕",
  transit: "大眾運輸",
};

/** 單一路段的估計（某一種交通方式） */
export interface LegEstimate {
  distanceMeters: number;
  durationSeconds: number;
}

/** 兩點之間的交通估計（兩種方式都算，前端可切換顯示） */
export interface TravelEstimates {
  driving: LegEstimate;
  transit: LegEstimate;
}

/**
 * 距離矩陣：matrix[fromId][toId] = 該路段估計。
 * 對應 Google Distance Matrix API 的回傳。
 */
export type DistanceMatrix = Record<string, Record<string, LegEstimate>>;

/** 行程中的一個停留點 */
export interface ItineraryStop {
  attraction: Attraction;
  /** 建議停留時間（分鐘） */
  stayMinutes: number;
  /** 從上一站過來的交通估計；每天第一站為 null */
  travelFromPrev: TravelEstimates | null;
}

/** 航班時間（當地時間，從 0:00 起算的分鐘數） */
export interface FlightSchedule {
  /** 去程抵達當地機場時間 */
  arrivalMinutes: number;
  /** 回程起飛時間 */
  departureMinutes: number;
  /** 機場名稱或地址（選填），用來精算機場↔飯店的實際交通時間 */
  airportAddress?: string;
  /** 地理編碼後的座標（伺服器端計算） */
  airportLocation?: LatLng;
}

/** 一段住宿：住哪間飯店、第幾晚到第幾晚（可中途換飯店） */
export interface HotelStay {
  id: string;
  name: string;
  address: string;
  /** 入住第幾晚（1 = 第一天晚上） */
  fromNight: number;
  /** 住到第幾晚（含） */
  toNight: number;
  /** 地址地理編碼後的座標（伺服器端計算，供估計飯店↔景點的交通時間） */
  location?: LatLng;
}

/** 當天晚上入住的飯店（或當天出發的起點飯店） */
export interface DayHotel {
  /** 對應原始 HotelStay 的 id，前端手動調整行程時用來查距離矩陣（key 為 `hotel-${id}`） */
  id: string;
  name: string;
  address: string;
  location?: LatLng;
}

/** 一天的行程 */
export interface DayPlan {
  /** 第幾天（從 1 開始） */
  day: number;
  /** 當天行程開始時間（分鐘；依航班/行李調整） */
  startMinutes: number;
  /** 當天行程須結束時間（分鐘；最後一天依回程航班推算） */
  endMinutes: number;
  /** 航班與行李相關提示 */
  notes?: string[];
  /** 今晚住宿（最後一天為 undefined） */
  hotel?: DayHotel;
  /** 今早出發的起點飯店（前一晚住的地方；第一天則是抵達後入住、寄放行李的飯店） */
  departureHotel?: DayHotel;
  /** 此日是否為自由行日（自由活動，不排景點） */
  free?: boolean;
  stops: ItineraryStop[];
}

/** 完整行程分析結果 */
export interface Itinerary {
  days: DayPlan[];
  /** 排程時用哪種交通方式的時間來決定順序 */
  optimizedFor: TravelMode;
  /** 納入排程的航班時間 */
  flight?: FlightSchedule;
  /** 標記為自由行的天數（1 起算） */
  freeDays?: number[];
}

// ---------- API 介面 ----------

/** POST /api/itinerary 的請求格式 */
export interface BuildItineraryRequest {
  attractions: Attraction[];
  /** 分配到幾天 */
  days: number;
  /** 以哪種交通方式優化順序（預設 driving） */
  optimizeFor?: TravelMode;
  /** 航班時間：第一天從抵達後開始、最後一天在起飛前結束 */
  flight?: FlightSchedule;
  /** 每晚住宿（可中途換飯店；影響寄放/搬運行李的時間） */
  hotelStays?: HotelStay[];
  /** 標記為自由行的天數（1 起算），這些天不排景點 */
  freeDays?: number[];
}

/** POST /api/itinerary 的回應格式 */
export interface BuildItineraryResponse {
  itinerary: Itinerary;
  /** 兩種交通方式的完整距離矩陣；前端手動調整行程順序時用來重算交通時間 */
  matrices?: { driving: DistanceMatrix; transit: DistanceMatrix };
}
