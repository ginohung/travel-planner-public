/**
 * 旅行報告 — 資料結構
 */

// ---------- 票券推薦 ----------

/** 一組票券關鍵字建議（KKday / Klook / ezTravel 搜尋用） */
export interface TicketSuggestion {
  /** 分類：一日遊 / 門票 / 網卡 / 交通 …… */
  category: string;
  /** 搜尋關鍵字 */
  keywords: string[];
}

export interface TicketRecommendRequest {
  country: string;
  city?: string;
  /** 行程中實際的景點名稱，讓推薦真正貼合這趟行程（而非只靠國家名稱猜） */
  attractions?: string[];
}

export interface TicketRecommendResponse {
  suggestions: TicketSuggestion[];
  /** 實際送給 AI 的 Prompt（方便除錯與展示） */
  promptUsed: string;
  /** AI 呼叫失敗、退回內建關鍵字時的提醒 */
  warnings?: string[];
}

// ---------- 貼心旅遊須知 ----------

export interface TravelInfo {
  country: string;
  /** 貨幣與匯率，例如「日圓 JPY・1 JPY ≈ 0.215 TWD」 */
  currency: { name: string; code: string; rateToTWD: number; note: string };
  /** 預期天氣（依出發月份） */
  weather: { month: number; summary: string; tempRange: string };
  /** 護照 / 簽證規定 */
  visa: string[];
  /** 建議穿著 */
  clothing: string[];
  /** 必備藥物與文件清單 */
  checklist: { meds: string[]; documents: string[] };
}

export interface TravelInfoRequest {
  country: string;
  /** 出發月份 1–12（預設當月） */
  month?: number;
}

export interface TravelInfoResponse {
  info: TravelInfo;
}

// ---------- 報告用的拆帳摘要（由費用儀表板寫入） ----------

export interface BudgetSummary {
  people: number;
  days: number;
  nights: number;
  groups: Array<{ label: string; memberCount: number }>;
  flightDesc: string;
  hotelDesc: string;
  transportDesc: string;
  flightTotal: number;
  hotelTotal: number;
  transportTotal: number;
  grandTotal: number;
  perPerson: number;
  perCouple: number;
}
